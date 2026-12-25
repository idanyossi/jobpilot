// Package ollama embeds text with a local model, through an Ollama server on
// the machine that runs JobPilot. It costs nothing, and no text leaves that
// machine.
//
// As with a hosted model, no text of a user may reach a log or an error: every
// error here is built from fixed words, a status code or a network error,
// never from Ollama's answer.
package ollama

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

// Model is the local model, as Ollama names it. ADR-0003 says why this one.
// Another model means changing what follows it here too, rag.EmbeddingDim, and
// the vector column with a migration.
const Model = "qwen3-embedding:0.6b"

const (
	// queryPrefix introduces a search, word for word as the model's authors
	// give it. Lines get no prefix. Without it, the right line came first for
	// 20 of our 40 test searches instead of 34.
	queryPrefix = "Instruct: Given a web search query, retrieve relevant passages that answer the query\nQuery:"

	// contextTokens is the longest text the model is loaded for. A line has at
	// most 60 words and a search 500 characters, so only a line with an
	// enormous "word", such as pasted encoded data, is longer. The model could
	// take 32,768, but memory is set aside for all of it.
	contextTokens = 2048
)

const (
	// DefaultURL is where Ollama listens unless told otherwise.
	DefaultURL = "http://127.0.0.1:11434"

	// defaultTimeout is only for a caller with no deadline of its own.
	defaultTimeout = 5 * time.Minute

	// maxResponse bounds what is read from one answer: a full batch of
	// vectors is about half a megabyte.
	maxResponse = 16 << 20
	// maxErrorBody bounds the error body read to tell failures apart.
	maxErrorBody = 8 << 10
)

// What the user reads. Whoever runs JobPilot locally is usually its user too.
const (
	reasonNotRunning = "The local model isn’t running. Start Ollama on the computer that runs JobPilot, then try again."
	reasonNoModel    = "The local model isn’t downloaded yet. Run “ollama pull " + Model + "” on the computer that runs JobPilot, then try again."
	reasonSlow       = "The local model took too long to answer. It may still be loading: try again in a minute."
	reasonStopped    = "Ollama stopped before it answered. Check that it’s running on the computer that runs JobPilot, then try again."
	reasonBusy       = "Ollama is busy with other work. Try again in a few minutes."
	reasonMemory     = "The computer that runs JobPilot doesn’t have enough free memory for the local model. Close other programs there, then try again."
	reasonWrongModel = "The local model gave an answer JobPilot can’t use. Run “ollama pull " + Model + "” on the computer that runs JobPilot, then try again."
	reasonLongLine   = "This line is too long for the local model. Replace the document with a version that splits or shortens it."
	reasonLongQuery  = "This search is too long for the local model. Use fewer words."
	reasonRefused    = "The local model couldn’t process this text. Try again, or change the wording."
)

// Options are an Embedder's settings. The zero value works.
type Options struct {
	BaseURL string // default: DefaultURL
}

// Embedder implements rag.Embedder.
type Embedder struct {
	client  *http.Client
	baseURL string
}

// New returns an Embedder. It doesn't call Ollama yet, so JobPilot can start
// first.
func New(o Options) *Embedder {
	e := &Embedder{baseURL: strings.TrimRight(o.BaseURL, "/")}
	if e.baseURL == "" {
		e.baseURL = DefaultURL
	}
	// Straight to Ollama: no proxy from the environment and no redirect may
	// take a line somewhere else.
	e.client = &http.Client{
		Transport:     &http.Transport{MaxIdleConnsPerHost: 2, IdleConnTimeout: time.Minute},
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
	return e
}

// Model implements rag.Embedder.
func (*Embedder) Model() string { return Model }

type request struct {
	Model string   `json:"model"`
	Input []string `json:"input"`
	// Truncate is always false: Ollama would otherwise cut a long text
	// silently, and its vector would stand for a part of it.
	Truncate bool    `json:"truncate"`
	Options  options `json:"options"`
}

type options struct {
	NumCtx int `json:"num_ctx"`
}

// Embed implements rag.Embedder. The model is the instance's own, so it
// ignores the user. The caller's deadline must leave room for Ollama to load
// the model, which it does on the first call and after five idle minutes.
func (e *Embedder) Embed(ctx context.Context, _ int64, purpose rag.Purpose, texts []string) ([][]float32, error) {
	if len(texts) == 0 {
		return nil, nil
	}
	if purpose == rag.Query {
		prefixed := make([]string, len(texts))
		for i, t := range texts {
			prefixed[i] = queryPrefix + t
		}
		texts = prefixed
	}
	body, err := json.Marshal(request{Model: Model, Input: texts, Options: options{NumCtx: contextTokens}})
	if err != nil {
		return nil, errors.New("ollama: encoding the request failed")
	}

	if _, ok := ctx.Deadline(); !ok {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, defaultTimeout)
		defer cancel()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, e.baseURL+"/api/embed", bytes.NewReader(body))
	if err != nil {
		return nil, errors.New("ollama: building the request failed")
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := e.client.Do(req)
	if err != nil {
		return nil, unanswered(ctx, err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, refused(resp, purpose)
	}

	raw, err := io.ReadAll(io.LimitReader(resp.Body, maxResponse+1))
	if err != nil {
		return nil, unanswered(ctx, err)
	}
	var out struct {
		Embeddings [][]float32 `json:"embeddings"`
	}
	if len(raw) > maxResponse || json.Unmarshal(raw, &out) != nil {
		return nil, &rag.Failure{Reason: reasonWrongModel, Err: errors.New("ollama: the answer could not be read")}
	}
	if len(out.Embeddings) != len(texts) {
		return nil, &rag.Failure{Reason: reasonWrongModel,
			Err: fmt.Errorf("ollama: %d vectors for %d texts", len(out.Embeddings), len(texts))}
	}
	for _, v := range out.Embeddings {
		if len(v) != rag.EmbeddingDim {
			return nil, &rag.Failure{Reason: reasonWrongModel,
				Err: fmt.Errorf("ollama: a vector has %d dimensions, want %d", len(v), rag.EmbeddingDim)}
		}
	}
	return out.Embeddings, nil
}

// unanswered explains a call that got no whole answer.
func unanswered(ctx context.Context, err error) error {
	if ctx.Err() != nil {
		return &rag.Failure{Reason: reasonSlow, Err: fmt.Errorf("ollama: no answer: %w", ctx.Err())}
	}
	var network *net.OpError
	if errors.As(err, &network) && network.Op == "dial" {
		return &rag.Failure{Reason: reasonNotRunning, Err: fmt.Errorf("ollama: %w", network)}
	}
	return &rag.Failure{Reason: reasonStopped, Err: errors.New("ollama: the connection broke before the answer")}
}

// refused explains an answer that isn't a success. Ollama gives no error
// codes, so some cases are told apart by a word in its message.
func refused(resp *http.Response, purpose rag.Purpose) error {
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxErrorBody)) // best effort
	message := strings.ToLower(string(raw))
	f := &rag.Failure{Err: fmt.Errorf("ollama: status %d", resp.StatusCode)}
	switch {
	case resp.StatusCode == http.StatusNotFound:
		f.Reason = reasonNoModel
	case resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode == http.StatusServiceUnavailable:
		f.Reason = reasonBusy
	case strings.Contains(message, "context length"):
		f.Reason, f.BadText = reasonLongLine, true
		if purpose == rag.Query {
			f.Reason = reasonLongQuery
		}
	case strings.Contains(message, "memory"):
		f.Reason = reasonMemory
	default:
		// Perhaps the text, perhaps not: Ollama also answers 500 when a text
		// breaks the model. Trying the lines one by one tells.
		f.Reason, f.BadText = reasonRefused, true
	}
	return f
}
