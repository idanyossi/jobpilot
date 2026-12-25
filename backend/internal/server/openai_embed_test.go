package server_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/idanyossi/jobpilot/backend/internal/experience"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
	"github.com/idanyossi/jobpilot/backend/internal/rag/openai"
)

// These tests run the OpenAI embedder end to end against a local server that
// stands in for OpenAI: the worker, the real key store and the database are
// real; the key and every line are made up.

// fakeOpenAI answers /v1/embeddings the way OpenAI does, and remembers the
// keys it was called with. status other than 200 makes it fail that way.
type fakeOpenAI struct {
	srv    *httptest.Server
	status atomic.Int32
	calls  atomic.Int32
	keys   chan string
}

func newFakeOpenAI(t *testing.T) *fakeOpenAI {
	f := &fakeOpenAI{keys: make(chan string, 100)}
	f.status.Store(http.StatusOK)
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.calls.Add(1)
		f.keys <- strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if s := int(f.status.Load()); s != http.StatusOK {
			w.WriteHeader(s)
			// Providers sometimes echo the request.
			_, _ = fmt.Fprintf(w, `{"error":{"message":"bad %s","type":"insufficient_quota"}}`, r.Header.Get("Authorization")) //nolint:gosec // a test server, not HTML
			return
		}
		var in struct{ Input []string }
		_ = json.NewDecoder(r.Body).Decode(&in)
		data := make([]map[string]any, len(in.Input))
		for i, text := range in.Input {
			v, _ := rag.FakeEmbedder{}.Embed(r.Context(), 0, rag.Line, []string{text})
			data[len(in.Input)-1-i] = map[string]any{"index": i, "embedding": v[0]} // reversed on purpose
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"data": data})
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func openAIWorker(b *browser, f *fakeOpenAI, logs *logBuffer) *experience.Worker {
	e := openai.New(b.api.keys, openai.Options{BaseURL: f.srv.URL})
	return experience.NewWorker(b.api.store, e, experience.WorkerOptions{
		Logger: slog.New(slog.NewTextHandler(logs, nil)), Now: b.api.clock.Now})
}

func failureOf(t *testing.T, b *browser, d map[string]any) string {
	t.Helper()
	for _, raw := range b.get(d)["lines"].([]any) {
		if s, _ := raw.(map[string]any)["failure"].(string); s != "" {
			return s
		}
	}
	return ""
}

func TestLinesWithoutAKeyFailWithAReasonThatPointsToSettingsAndRetryAfterSavingOne(t *testing.T) {
	b := queueing(t)
	f := newFakeOpenAI(t)
	logs := &logBuffer{}
	d := doc(b.addDocument("Resume", "resume", resume))

	b.api.drain(openAIWorker(b, f, logs))

	expectProgress(t, b.get(d), 0, 0, 3)
	if r := failureOf(t, b, d); !strings.Contains(r, "Settings") || f.calls.Load() != 0 {
		t.Fatalf("reason %q, OpenAI called %d times", r, f.calls.Load())
	}

	expectStatus(t, b.putKey(keyOne), http.StatusOK)
	expectStatus(t, b.do(http.MethodPost, path(d)+"/retry", nil), http.StatusOK)
	b.api.drain(openAIWorker(b, f, logs))

	expectProgress(t, b.get(d), 0, 3, 0)
	if got := <-f.keys; got != keyOne {
		t.Errorf("OpenAI was called with the wrong key")
	}
}

func TestEachFailureKeepsTheLinesAndNeverLogsTheKeyOrTheText(t *testing.T) {
	for _, status := range []int{http.StatusUnauthorized, http.StatusTooManyRequests, http.StatusServiceUnavailable} {
		t.Run(fmt.Sprint(status), func(t *testing.T) {
			b := queueing(t)
			expectStatus(t, b.putKey(keyOne), http.StatusOK)
			f := newFakeOpenAI(t)
			f.status.Store(int32(status)) //nolint:gosec // an HTTP status
			logs := &logBuffer{}
			d := doc(b.addDocument("Resume", "resume", resume))

			b.api.drain(openAIWorker(b, f, logs))

			expectProgress(t, b.get(d), 0, 0, 3)
			if failureOf(t, b, d) == "" {
				t.Error("no reason was recorded")
			}
			// The lines are all still there, to retry.
			if n := len(b.get(d)["lines"].([]any)); n != 3 {
				t.Errorf("%d lines left", n)
			}
			out := logs.String()
			if !strings.Contains(out, "embedding failed") {
				t.Fatalf("expected the failure to be logged:\n%s", out)
			}
			for _, secret := range []string{keyOne, "WXYZ", "Bearer", "Zanzibar"} {
				if strings.Contains(out, secret) {
					t.Errorf("the log contains %q:\n%s", secret, out)
				}
			}
			for _, line := range strings.Split(resume, "\n") {
				if line = strings.TrimSpace(line); len(line) > 12 && strings.Contains(out, line) {
					t.Errorf("the log contains the line %q", line)
				}
			}
		})
	}
}

func TestSearchShowsTheSameReasonsAsLines(t *testing.T) {
	b := queueing(t)
	f := newFakeOpenAI(t)
	s := experience.NewSearcher(b.api.store, openai.New(b.api.keys, openai.Options{BaseURL: f.srv.URL}))
	id := userID(t, b)

	_, err := s.Search(t.Context(), id, "leadership")
	var failure *rag.Failure
	if !errors.As(err, &failure) || !strings.Contains(failure.Reason, "Settings") {
		t.Fatalf("err = %v", err)
	}

	expectStatus(t, b.putKey(keyOne), http.StatusOK)
	f.status.Store(http.StatusTooManyRequests)
	_, err = s.Search(t.Context(), id, "leadership")
	if !errors.As(err, &failure) || !strings.Contains(failure.Reason, "credit") ||
		strings.Contains(err.Error(), keyOne) || strings.Contains(err.Error(), "leadership") {
		t.Fatalf("err = %v", err)
	}
}
