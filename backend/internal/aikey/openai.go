package aikey

import (
	"context"
	"io"
	"net/http"
	"strings"
	"time"
)

// OpenAIBaseURL is the API address.
const OpenAIBaseURL = "https://api.openai.com"

// OpenAIVerifier checks an OpenAI key by listing models, which costs nothing.
//
// A restricted key may be allowed to create embeddings (permission "Model
// capabilities") but not to list models (permission "List models"), and
// OpenAI then answers the listing with 401 or 403. Such a key works for
// JobPilot, so after a refusal the verifier tries one tiny embedding request,
// the only thing JobPilot uses the key for. A wrong key fails that too, at no
// cost.
type OpenAIVerifier struct {
	client  *http.Client
	baseURL string
	timeout time.Duration
}

// NewOpenAIVerifier returns a verifier. A nil client means a fresh one.
func NewOpenAIVerifier(client *http.Client, baseURL string, timeout time.Duration) *OpenAIVerifier {
	if client == nil {
		client = &http.Client{}
	}
	// Never follow a redirect: the key would travel with it.
	c := *client
	c.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	client = &c
	return &OpenAIVerifier{client: client, baseURL: baseURL, timeout: timeout}
}

// Verify implements Verifier. 401 and 403 mean the key is wrong; 429, 5xx,
// timeouts and network errors mean we don't know. The errors it returns are
// bare sentinels: errors from the HTTP client and the response body can quote
// the request, so they are never passed on.
func (v *OpenAIVerifier) Verify(ctx context.Context, provider Provider, key string) error {
	if provider != OpenAI {
		return ErrUnknownProvider
	}
	ctx, cancel := context.WithTimeout(ctx, v.timeout)
	defer cancel()
	status, err := v.call(ctx, http.MethodGet, "/v1/models", "", key)
	if err != nil {
		return err
	}
	if status == http.StatusUnauthorized || status == http.StatusForbidden {
		// Maybe a restricted key that can't list models: try what we need.
		status, err = v.call(ctx, http.MethodPost, "/v1/embeddings",
			`{"model":"text-embedding-3-small","input":"ok","dimensions":8}`, key)
		if err != nil {
			return err
		}
	}
	switch status {
	case http.StatusOK:
		return nil
	case http.StatusUnauthorized, http.StatusForbidden:
		return ErrRejected
	default:
		return ErrUnavailable
	}
}

// call makes one request and returns its status. The error is always
// ErrUnavailable: the HTTP client's errors can quote the request.
func (v *OpenAIVerifier) call(ctx context.Context, method, path, body, key string) (int, error) {
	var rd io.Reader
	if body != "" {
		rd = strings.NewReader(body)
	}
	req, err := http.NewRequestWithContext(ctx, method, v.baseURL+path, rd)
	if err != nil {
		return 0, ErrUnavailable
	}
	req.Header.Set("Authorization", "Bearer "+key)
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := v.client.Do(req)
	if err != nil {
		return 0, ErrUnavailable
	}
	defer func() { _ = resp.Body.Close() }()
	// The body is never read for content; drain a little so the connection can be reused.
	_, _ = io.CopyN(io.Discard, resp.Body, 4<<10)
	return resp.StatusCode, nil
}
