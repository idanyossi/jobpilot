package openai_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/aikey"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
	"github.com/idanyossi/jobpilot/backend/internal/rag/openai"
)

// Nothing here calls OpenAI: a local server stands in, and every key and
// text is made up.
const (
	madeUpKey  = "demo-key-0123456789-WXYZ"
	secretText = "Led the Zanzibar migration"
)

type keys struct {
	key      string
	provider aikey.Provider
	err      error
	asked    []int64
}

func (k *keys) Key(_ context.Context, userID int64) (string, aikey.Provider, error) {
	k.asked = append(k.asked, userID)
	return k.key, k.provider, k.err
}

func haveKey() *keys { return &keys{key: madeUpKey, provider: aikey.OpenAI} }

func vector(first float32) []float32 {
	v := make([]float32, rag.EmbeddingDim)
	v[0] = first
	return v
}

func serve(t *testing.T, h http.HandlerFunc) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv
}

func embedWith(t *testing.T, k *keys, srv *httptest.Server, texts ...string) ([][]float32, error) {
	t.Helper()
	e := openai.New(k, openai.Options{BaseURL: srv.URL, Timeout: time.Second})
	return e.Embed(t.Context(), 7, rag.Line, texts)
}

func reasonOf(t *testing.T, err error) string {
	t.Helper()
	var f *rag.Failure
	if !errors.As(err, &f) {
		t.Fatalf("err = %v, want a *rag.Failure", err)
	}
	return f.Reason
}

func TestItAsksForExactlyEmbeddingDimNumbersWithTheOwnersKey(t *testing.T) {
	var got struct {
		Model          string
		EncodingFormat string `json:"encoding_format"`
		Input          []string
		Dimensions     int
	}
	var path, auth string
	srv := serve(t, func(w http.ResponseWriter, r *http.Request) {
		path, auth = r.URL.Path, r.Header.Get("Authorization")
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = fmt.Fprint(w, `{"data":[{"index":0,"embedding":[]}]}`)
	})
	k := haveKey()
	_, _ = embedWith(t, k, srv, "a")
	if path != "/v1/embeddings" || auth != "Bearer "+madeUpKey {
		t.Errorf("path %q, auth %q", path, auth)
	}
	if got.Model != "text-embedding-3-small" || got.Dimensions != rag.EmbeddingDim || got.EncodingFormat != "float" {
		t.Errorf("request = %+v", got)
	}
	if len(k.asked) != 1 || k.asked[0] != 7 {
		t.Errorf("key asked for users %v, want [7]", k.asked)
	}
}

func TestVectorsAreMatchedToTextsByIndexNotByOrder(t *testing.T) {
	srv := serve(t, func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"data": []map[string]any{
			{"index": 2, "embedding": vector(3)},
			{"index": 0, "embedding": vector(1)},
			{"index": 1, "embedding": vector(2)},
		}})
	})
	got, err := embedWith(t, haveKey(), srv, "a", "b", "c")
	if err != nil {
		t.Fatal(err)
	}
	for i, v := range got {
		if v[0] != float32(i+1) {
			t.Errorf("vector %d starts with %v", i, v[0])
		}
	}
}

func TestAnAnswerThatDoesNotMatchTheTextsIsAFailure(t *testing.T) {
	bodies := map[string]string{
		"too few":        `{"data":[{"index":0,"embedding":[1]}]}`,
		"repeated index": `{"data":[{"index":0,"embedding":[1]},{"index":0,"embedding":[1]}]}`,
		"index too big":  `{"data":[{"index":0,"embedding":[1]},{"index":5,"embedding":[1]}]}`,
		"no index":       `{"data":[{"embedding":[1]},{"embedding":[1]}]}`,
		"not json":       `<html>`,
	}
	for name, body := range bodies {
		t.Run(name, func(t *testing.T) {
			srv := serve(t, func(w http.ResponseWriter, _ *http.Request) { _, _ = fmt.Fprint(w, body) })
			_, err := embedWith(t, haveKey(), srv, "a", "b")
			reasonOf(t, err)
		})
	}
}

func TestEachCaseTheUserCanActOnHasItsOwnReason(t *testing.T) {
	cases := []struct {
		name   string
		status int
		body   string
		want   string
	}{
		{"key refused", 401, `{"error":{"code":"invalid_api_key"}}`, "Settings"},
		{"key lacks permission", 403, `{}`, "Settings"},
		{"no quota by type", 429, `{"error":{"type":"insufficient_quota"}}`, "credit"},
		{"no quota by code", 429, `{"error":{"code":"billing_not_active"}}`, "credit"},
		{"rate limited", 429, `{"error":{"code":"rate_limit_exceeded","type":"rate_limit_error"}}`, "busy or can’t be reached"},
		{"overloaded", 503, `{}`, "busy or can’t be reached"},
		{"server error", 500, `oops`, "busy or can’t be reached"},
		{"model not allowed", 404, `{"error":{"code":"model_not_found"}}`, "text-embedding-3-small"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv := serve(t, func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = fmt.Fprint(w, tc.body)
			})
			_, err := embedWith(t, haveKey(), srv, "a")
			if r := reasonOf(t, err); !strings.Contains(r, tc.want) {
				t.Errorf("reason = %q, want it to contain %q", r, tc.want)
			}
		})
	}
}

func TestNoKeyPointsToSettingsWithoutCallingOpenAI(t *testing.T) {
	var calls atomic.Int32
	srv := serve(t, func(http.ResponseWriter, *http.Request) { calls.Add(1) })
	for name, k := range map[string]*keys{
		"none saved":     {err: aikey.ErrNoKey},
		"other provider": {key: madeUpKey, provider: "someone-else"},
	} {
		_, err := embedWith(t, k, srv, "a")
		if r := reasonOf(t, err); !strings.Contains(r, "Settings") {
			t.Errorf("%s: reason = %q", name, r)
		}
	}
	if calls.Load() != 0 {
		t.Errorf("OpenAI was called %d times", calls.Load())
	}
}

// Only a key that can't be decrypted asks for a new one. A database that
// failed says nothing about the key.
func TestFailingToReadTheKeyBlamesTheKeyOnlyWhenItIsTheKey(t *testing.T) {
	srv := serve(t, func(http.ResponseWriter, *http.Request) { t.Error("OpenAI was called") })

	_, err := embedWith(t, &keys{err: aikey.ErrUnreadable}, srv, "a")
	if r := reasonOf(t, err); !strings.Contains(r, "Settings") || strings.Contains(r, "refused") {
		t.Errorf("undecryptable: reason = %q", r)
	}

	down := errors.New("aikey: read: connection refused")
	_, err = embedWith(t, &keys{err: down}, srv, "a")
	if r := reasonOf(t, err); strings.Contains(r, "Settings") || strings.Contains(r, "refused") || !strings.Contains(r, "Try again") {
		t.Errorf("database down: reason = %q", r)
	}
	if !errors.Is(err, down) {
		t.Errorf("the cause isn't logged: %v", err)
	}
}

func TestOnlyATextOpenAIRejectsIsBlamedOnTheText(t *testing.T) {
	for status, want := range map[int]bool{400: true, 401: false, 429: false, 500: false} {
		srv := serve(t, func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(status) })
		_, err := embedWith(t, haveKey(), srv, "a")
		var f *rag.Failure
		if !errors.As(err, &f) || f.BadText != want {
			t.Errorf("status %d: %+v, want bad text %v", status, f, want)
		}
	}
}

func TestRedirectsAreNotFollowed(t *testing.T) {
	var elsewhere atomic.Int32
	other := serve(t, func(http.ResponseWriter, *http.Request) { elsewhere.Add(1) })
	srv := serve(t, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL, http.StatusTemporaryRedirect)
	})
	_, err := embedWith(t, haveKey(), srv, "a")
	reasonOf(t, err)
	if elsewhere.Load() != 0 {
		t.Error("the redirect was followed, with the key")
	}
}

func TestASlowAnswerTimesOut(t *testing.T) {
	release := make(chan struct{})
	srv := serve(t, func(http.ResponseWriter, *http.Request) { <-release })
	t.Cleanup(func() { close(release) })
	e := openai.New(haveKey(), openai.Options{BaseURL: srv.URL, Timeout: 50 * time.Millisecond})
	start := time.Now()
	_, err := e.Embed(t.Context(), 1, rag.Line, []string{"a"})
	if !strings.Contains(reasonOf(t, err), "busy or can’t be reached") || time.Since(start) > 2*time.Second {
		t.Fatalf("err %v after %v", err, time.Since(start))
	}
}

func TestAnEnormousAnswerIsNotReadWhole(t *testing.T) {
	srv := serve(t, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprint(w, `{"data":[{"index":0,"embedding":[`)
		chunk := strings.Repeat("0.1,", 1<<16)
		for range 100 { // about 26 MB, over the limit
			if _, err := fmt.Fprint(w, chunk); err != nil {
				return
			}
		}
		_, _ = fmt.Fprint(w, `0]}]}`)
	})
	_, err := embedWith(t, haveKey(), srv, "a")
	reasonOf(t, err)
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

// Neither the key nor the text may be in any error, whatever the transport or
// the provider says.
func TestNeitherTheKeyNorTheTextReachesAnError(t *testing.T) {
	leaky := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return nil, errors.New("dial failed for " + r.Header.Get("Authorization") + " " + secretText)
	})}
	echo := func(status int) http.HandlerFunc {
		return func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(status)
			_, _ = fmt.Fprint(w, `{"error":{"message":"bad `+madeUpKey+` for `+secretText+`"}}`)
		}
	}
	check := func(name string, err error) {
		t.Helper()
		var f *rag.Failure
		if !errors.As(err, &f) {
			t.Errorf("%s: err = %v", name, err)
			return
		}
		for _, s := range []string{err.Error(), f.Reason, fmt.Sprintf("%+v %#v", err, err)} {
			if strings.Contains(s, madeUpKey) || strings.Contains(s, secretText) || strings.Contains(s, "Bearer") {
				t.Errorf("%s: error leaks: %s", name, s)
			}
		}
	}
	e := openai.New(haveKey(), openai.Options{Client: leaky, BaseURL: "http://openai.invalid", Timeout: time.Second})
	_, err := e.Embed(t.Context(), 1, rag.Line, []string{secretText})
	check("transport", err)
	for _, status := range []int{400, 401, 403, 404, 429, 500} {
		_, err := embedWith(t, haveKey(), serve(t, echo(status)), secretText)
		check(fmt.Sprint("status ", status), err)
	}
}
