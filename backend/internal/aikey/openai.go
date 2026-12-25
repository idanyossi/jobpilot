package aikey

import (
	"context"
	"io"
	"net/http"
	"time"
)

// OpenAIBaseURL is the API address.
const OpenAIBaseURL = "https://api.openai.com"

// OpenAIVerifier checks an OpenAI key by listing models, which costs nothing.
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
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.baseURL+"/v1/models", nil)
	if err != nil {
		return ErrUnavailable
	}
	req.Header.Set("Authorization", "Bearer "+key)
	resp, err := v.client.Do(req)
	if err != nil {
		return ErrUnavailable
	}
	defer func() { _ = resp.Body.Close() }()
	// The body is never read for content; drain a little so the connection can be reused.
	_, _ = io.CopyN(io.Discard, resp.Body, 4<<10)
	switch resp.StatusCode {
	case http.StatusOK:
		return nil
	case http.StatusUnauthorized, http.StatusForbidden:
		return ErrRejected
	default:
		return ErrUnavailable
	}
}
