package aikey_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/aikey"
)

const madeUpKey = "demo-key-0123456789-WXYZ"

func verifyAgainst(t *testing.T, h http.HandlerFunc, client *http.Client) error {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return aikey.NewOpenAIVerifier(client, srv.URL, time.Second).Verify(t.Context(), aikey.OpenAI, madeUpKey)
}

func TestOpenAIAcceptsAKeyItListsModelsWith(t *testing.T) {
	var path, auth string
	err := verifyAgainst(t, func(w http.ResponseWriter, r *http.Request) {
		path, auth = r.URL.Path, r.Header.Get("Authorization")
		_, _ = w.Write([]byte(`{"data":[]}`))
	}, nil)
	if err != nil || path != "/v1/models" || auth != "Bearer "+madeUpKey {
		t.Fatalf("err %v, path %q, auth %q", err, path, auth)
	}
}

func TestOnlyARefusalMeansTheKeyIsWrong(t *testing.T) {
	cases := map[int]error{
		http.StatusUnauthorized:        aikey.ErrRejected,
		http.StatusForbidden:           aikey.ErrRejected,
		http.StatusTooManyRequests:     aikey.ErrUnavailable,
		http.StatusInternalServerError: aikey.ErrUnavailable,
		http.StatusServiceUnavailable:  aikey.ErrUnavailable,
		http.StatusNotFound:            aikey.ErrUnavailable,
		http.StatusFound:               aikey.ErrUnavailable, // redirects are not followed
	}
	for status, want := range cases {
		err := verifyAgainst(t, func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Location", "http://elsewhere.invalid/")
			w.WriteHeader(status)
		}, nil)
		if !errors.Is(err, want) {
			t.Errorf("status %d: err = %v, want %v", status, err, want)
		}
	}
}

func TestErrorsNeverQuoteTheKeyOrTheProvidersAnswer(t *testing.T) {
	// The provider echoes the key in its body.
	err := verifyAgainst(t, func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "bad key "+madeUpKey, http.StatusUnauthorized)
	}, nil)
	if err == nil || strings.Contains(err.Error(), madeUpKey) {
		t.Fatalf("err = %v", err)
	}
	// A transport that fails with the key in its message.
	failing := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		return nil, errors.New("dial failed for " + r.Header.Get("Authorization"))
	})}
	err = verifyAgainst(t, func(http.ResponseWriter, *http.Request) {}, failing)
	if !errors.Is(err, aikey.ErrUnavailable) || strings.Contains(err.Error(), madeUpKey) {
		t.Fatalf("err = %v", err)
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestASlowProviderTimesOutAsUnavailable(t *testing.T) {
	release := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { <-release }))
	t.Cleanup(srv.Close)
	t.Cleanup(func() { close(release) })
	v := aikey.NewOpenAIVerifier(nil, srv.URL, 50*time.Millisecond)
	start := time.Now()
	err := v.Verify(context.Background(), aikey.OpenAI, madeUpKey)
	if !errors.Is(err, aikey.ErrUnavailable) || time.Since(start) > 2*time.Second {
		t.Fatalf("err %v after %v", err, time.Since(start))
	}
}

func TestARestrictedKeyThatCannotListModelsButCanEmbedIsAccepted(t *testing.T) {
	var embedded bool
	err := verifyAgainst(t, func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/models":
			w.WriteHeader(http.StatusForbidden)
		case "/v1/embeddings":
			embedded = r.Method == http.MethodPost && r.Header.Get("Authorization") == "Bearer "+madeUpKey
			_, _ = w.Write([]byte(`{"data":[]}`))
		}
	}, nil)
	if err != nil || !embedded {
		t.Fatalf("err %v, embedded %v", err, embedded)
	}
}

func TestAKeyRefusedEverywhereIsRejected(t *testing.T) {
	err := verifyAgainst(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
	}, nil)
	if !errors.Is(err, aikey.ErrRejected) {
		t.Fatalf("err = %v", err)
	}
}
