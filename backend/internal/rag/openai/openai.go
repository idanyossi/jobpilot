// Package openai embeds text with OpenAI's embeddings API, on the key of the
// user whose text it is.
//
// Neither the key nor the text of any line may reach a log or an error, so
// every error made here is built from fixed words and a status code. An error
// from the HTTP client, or a response body, can quote the request and is
// never passed on.
package openai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/aikey"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

// Model is OpenAI's small embedding model, asked for EmbeddingDim numbers.
const Model = "text-embedding-3-small"

const (
	// maxResponse bounds what is read from one answer: a full batch of
	// vectors is about a megabyte.
	maxResponse = 16 << 20
	// maxErrorBody bounds the error body read to tell quota from rate limits.
	maxErrorBody = 8 << 10
)

// What the user reads. The first three send them to Settings.
const (
	reasonNoKey    = "No OpenAI key is saved. Add one in Settings, under Your AI key, then try again."
	reasonRefused  = "OpenAI refused your key. Replace it in Settings, under Your AI key, then try again."
	reasonBadKey   = "Your saved OpenAI key can’t be read any more. Save it again in Settings, under Your AI key, then try again."
	reasonLookup   = "JobPilot couldn’t look up your OpenAI key just now. Try again in a few minutes."
	reasonQuota    = "Your OpenAI account has no credit or spending limit left. Fix that in your OpenAI billing settings, then try again."
	reasonBusy     = "OpenAI is busy or can’t be reached right now. Try again in a few minutes."
	reasonNoModel  = "Your OpenAI key isn’t allowed to use the " + Model + " model. Allow it in OpenAI, or replace the key in Settings, under Your AI key."
	reasonRejected = "OpenAI didn’t accept this text. Try again later."
)

// Keys gives a user's own key. *aikey.Store does.
type Keys interface {
	Key(ctx context.Context, userID int64) (string, aikey.Provider, error)
}

// Options are an Embedder's settings. The zero value works.
type Options struct {
	Client  *http.Client  // default: a fresh one
	BaseURL string        // default: aikey.OpenAIBaseURL; tests point it at a fake
	Timeout time.Duration // per call; default 30s
}

// Embedder implements rag.Embedder.
type Embedder struct {
	keys    Keys
	client  *http.Client
	baseURL string
	timeout time.Duration
}

// New returns an Embedder.
func New(keys Keys, o Options) *Embedder {
	c := &http.Client{}
	if o.Client != nil {
		cc := *o.Client
		c = &cc
	}
	// Never follow a redirect: the key would travel with it.
	c.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	e := &Embedder{keys: keys, client: c, baseURL: o.BaseURL, timeout: o.Timeout}
	if e.baseURL == "" {
		e.baseURL = aikey.OpenAIBaseURL
	}
	if e.timeout <= 0 {
		e.timeout = 30 * time.Second
	}
	return e
}

// Model implements rag.Embedder.
func (*Embedder) Model() string { return Model }

type request struct {
	Model          string   `json:"model"`
	Input          []string `json:"input"`
	Dimensions     int      `json:"dimensions"`
	EncodingFormat string   `json:"encoding_format"`
}

type response struct {
	Data []struct {
		Index     *int      `json:"index"`
		Embedding []float32 `json:"embedding"`
	} `json:"data"`
}

type errorBody struct {
	Error struct {
		Type string `json:"type"`
		Code string `json:"code"`
	} `json:"error"`
}

// Embed implements rag.Embedder with the key of userID. The model treats
// lines and searches alike, so it ignores the purpose.
func (e *Embedder) Embed(ctx context.Context, userID int64, _ rag.Purpose, texts []string) ([][]float32, error) {
	if len(texts) == 0 {
		return nil, nil
	}
	key, provider, err := e.keys.Key(ctx, userID)
	switch {
	case errors.Is(err, aikey.ErrNoKey):
		return nil, &rag.Failure{Reason: reasonNoKey, Err: aikey.ErrNoKey}
	case errors.Is(err, aikey.ErrUnreadable):
		return nil, &rag.Failure{Reason: reasonBadKey, Err: aikey.ErrUnreadable}
	case err != nil:
		// The database failed, which says nothing about the key. The error is
		// the store's own, which never holds the key.
		return nil, &rag.Failure{Reason: reasonLookup, Err: fmt.Errorf("openai: looking up the key: %w", err)}
	case provider != aikey.OpenAI:
		return nil, &rag.Failure{Reason: reasonNoKey, Err: errors.New("openai: the saved key is for another provider")}
	}

	body, err := json.Marshal(request{Model: Model, Input: texts, Dimensions: rag.EmbeddingDim, EncodingFormat: "float"})
	if err != nil {
		return nil, errors.New("openai: encoding the request failed")
	}
	ctx, cancel := context.WithTimeout(ctx, e.timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, e.baseURL+"/v1/embeddings", bytes.NewReader(body))
	if err != nil {
		return nil, errors.New("openai: building the request failed")
	}
	req.Header.Set("Authorization", "Bearer "+key)
	req.Header.Set("Content-Type", "application/json")

	resp, err := e.client.Do(req)
	if err != nil {
		// The client's error can quote the request; keep only the kind.
		if ctx.Err() != nil {
			return nil, &rag.Failure{Reason: reasonBusy, Err: fmt.Errorf("openai: no answer: %w", ctx.Err())}
		}
		return nil, &rag.Failure{Reason: reasonBusy, Err: errors.New("openai: the request failed")}
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusOK {
		return nil, failureFor(resp)
	}
	return decode(resp.Body, len(texts))
}

// failureFor turns an answer that isn't a success into a Failure.
func failureFor(resp *http.Response) error {
	var eb errorBody
	_ = json.NewDecoder(io.LimitReader(resp.Body, maxErrorBody)).Decode(&eb) // best effort
	cause := fmt.Errorf("openai: status %d", resp.StatusCode)
	reason, badText := reasonBusy, false
	switch resp.StatusCode {
	case http.StatusUnauthorized, http.StatusForbidden:
		reason = reasonRefused
	case http.StatusNotFound:
		if eb.Error.Code == "model_not_found" {
			reason = reasonNoModel
		}
	case http.StatusTooManyRequests:
		// OpenAI answers 429 both for a busy moment and for no money left.
		if isQuota(eb) {
			reason = reasonQuota
		}
	case http.StatusBadRequest, http.StatusUnprocessableEntity:
		reason, badText = reasonRejected, true
	}
	return &rag.Failure{Reason: reason, Err: cause, BadText: badText}
}

// isQuota reports an answer that says the account has run out of credit or hit
// a spending limit, which retrying won't fix.
func isQuota(eb errorBody) bool {
	if eb.Error.Type == "insufficient_quota" {
		return true
	}
	switch eb.Error.Code {
	case "insufficient_quota", "credit_balance_exhausted", "billing_not_active",
		"project_spend_limit_exceeded", "api_key_spend_limit_exceeded",
		"organization_spend_limit_exceeded", "organization_usage_limit_exceeded":
		return true
	}
	return false
}

// decode reads at most maxResponse bytes and puts each vector at the position
// its index names, as OpenAI's documentation asks.
func decode(r io.Reader, want int) ([][]float32, error) {
	lr := &io.LimitedReader{R: r, N: maxResponse + 1}
	var out response
	if err := json.NewDecoder(lr).Decode(&out); err != nil || lr.N <= 0 {
		return nil, &rag.Failure{Reason: reasonBusy, Err: errors.New("openai: the answer could not be read")}
	}
	bad := func(why string) error {
		return &rag.Failure{Reason: reasonBusy, Err: errors.New("openai: " + why)}
	}
	if len(out.Data) != want {
		return nil, bad("wrong number of vectors")
	}
	vectors := make([][]float32, want)
	for _, d := range out.Data {
		if d.Index == nil || *d.Index < 0 || *d.Index >= want || vectors[*d.Index] != nil {
			return nil, bad("a vector has a missing, repeated or impossible index")
		}
		vectors[*d.Index] = d.Embedding
	}
	return vectors, nil
}
