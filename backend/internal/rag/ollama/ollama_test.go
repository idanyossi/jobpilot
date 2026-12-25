package ollama_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/rag"
	"github.com/idanyossi/jobpilot/backend/internal/rag/ollama"
)

// Nothing here needs Ollama: a local server stands in for it, with the
// answers Ollama 0.40 gives.

const secretText = "Led the Zanzibar migration"

func serve(t *testing.T, h http.HandlerFunc) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv
}

func embed(t *testing.T, srv *httptest.Server, purpose rag.Purpose, texts ...string) ([][]float32, error) {
	t.Helper()
	return ollama.New(ollama.Options{BaseURL: srv.URL + "/"}).Embed(t.Context(), 7, purpose, texts)
}

func failureOf(t *testing.T, err error) *rag.Failure {
	t.Helper()
	var f *rag.Failure
	if !errors.As(err, &f) {
		t.Fatalf("err = %v, want a *rag.Failure", err)
	}
	return f
}

func vectors(n, dim int) string {
	all := make([][]float32, n)
	for i := range all {
		all[i] = make([]float32, dim)
		all[i][0] = float32(i + 1)
	}
	b, _ := json.Marshal(map[string]any{"embeddings": all})
	return string(b)
}

func TestLinesGoAsTheyAreAndSearchesWithTheModelsInstruction(t *testing.T) {
	var got struct {
		Model    string
		Input    []string
		Truncate *bool
		Options  struct {
			NumCtx int `json:"num_ctx"`
		}
	}
	var path string
	srv := serve(t, func(w http.ResponseWriter, r *http.Request) {
		path = r.URL.Path
		_ = json.NewDecoder(r.Body).Decode(&got)
		_, _ = io.WriteString(w, vectors(len(got.Input), rag.EmbeddingDim))
	})

	out, err := embed(t, srv, rag.Line, "a", "b")
	if err != nil || len(out) != 2 || out[0][0] != 1 || out[1][0] != 2 {
		t.Fatalf("%d vectors, %v", len(out), err)
	}
	if path != "/api/embed" || got.Model != ollama.Model || fmt.Sprint(got.Input) != "[a b]" {
		t.Errorf("path %q, request %+v", path, got)
	}
	// Left out, truncate means true.
	if got.Truncate == nil || *got.Truncate || got.Options.NumCtx == 0 {
		t.Errorf("a long text could be cut silently: %+v", got)
	}

	if _, err := embed(t, srv, rag.Query, "led a team"); err != nil {
		t.Fatal(err)
	}
	if q := got.Input[0]; !strings.HasPrefix(q, "Instruct: ") || !strings.HasSuffix(q, "\nQuery:led a team") {
		t.Errorf("query sent as %q", q)
	}
}

func TestEachRefusalSaysWhatToDo(t *testing.T) {
	const long = `{"error":"the input length exceeds the context length"}`
	for _, tc := range []struct {
		name    string
		status  int
		body    string
		purpose rag.Purpose
		want    string
		badText bool
	}{
		{"no model", 404, `{"error":"model 'qwen3-embedding:0.6b' not found"}`, rag.Line, "ollama pull qwen3-embedding:0.6b", false},
		{"long line", 400, long, rag.Line, "line is too long", true},
		{"long search", 400, long, rag.Query, "search is too long", true},
		{"no memory", 500, `{"error":"model requires more system memory (1.2 GiB) than is available"}`, rag.Line, "free memory", false},
		{"busy", 503, `{"error":"server busy"}`, rag.Line, "busy", false},
		{"broken by a text", 500, `{"error":"json: unsupported value: NaN"}`, rag.Line, "couldn’t process this text", true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv := serve(t, func(w http.ResponseWriter, _ *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = io.WriteString(w, tc.body)
			})
			_, err := embed(t, srv, tc.purpose, "a")
			if f := failureOf(t, err); !strings.Contains(f.Reason, tc.want) || f.BadText != tc.badText {
				t.Errorf("failure = %+v, want %q, bad text %v", f, tc.want, tc.badText)
			}
		})
	}
}

func TestOllamaNotRunning(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	srv.Close() // its port now refuses connections
	_, err := embed(t, srv, rag.Line, "a")
	if f := failureOf(t, err); !strings.Contains(f.Reason, "Start Ollama") || f.BadText {
		t.Errorf("failure = %+v", f)
	}
}

func TestOllamaStoppingHalfway(t *testing.T) {
	srv := serve(t, func(http.ResponseWriter, *http.Request) { panic(http.ErrAbortHandler) })
	_, err := embed(t, srv, rag.Line, "a")
	if f := failureOf(t, err); !strings.Contains(f.Reason, "stopped") || f.BadText {
		t.Errorf("failure = %+v", f)
	}
}

func TestAModelStillLoadingAtTheDeadline(t *testing.T) {
	release := make(chan struct{})
	srv := serve(t, func(http.ResponseWriter, *http.Request) { <-release })
	t.Cleanup(func() { close(release) })
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()
	_, err := ollama.New(ollama.Options{BaseURL: srv.URL}).Embed(ctx, 1, rag.Line, []string{"a"})
	if f := failureOf(t, err); !strings.Contains(f.Reason, "still be loading") || f.BadText {
		t.Errorf("failure = %+v", f)
	}
}

func TestAnAnswerThatIsNotTheModelsIsAFailure(t *testing.T) {
	for name, body := range map[string]string{
		"too few":     vectors(1, rag.EmbeddingDim),
		"wrong size":  vectors(2, 768),
		"not json":    "<html>",
		"no vectors":  "{}",
		"far too big": `{"embeddings":[[` + strings.Repeat("0.123456,", 2<<20),
	} {
		t.Run(name, func(t *testing.T) {
			srv := serve(t, func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, body) })
			_, err := embed(t, srv, rag.Line, "a", "b")
			if f := failureOf(t, err); f.BadText || !strings.Contains(f.Reason, "ollama pull") {
				t.Errorf("failure = %+v", f)
			}
		})
	}
}

// Lines go to Ollama's address and nowhere else.
func TestNeitherARedirectNorAProxyIsFollowed(t *testing.T) {
	var elsewhere atomic.Int32
	other := serve(t, func(http.ResponseWriter, *http.Request) { elsewhere.Add(1) })
	t.Setenv("HTTP_PROXY", other.URL)
	srv := serve(t, func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL, http.StatusTemporaryRedirect)
	})
	_, err := embed(t, srv, rag.Line, "a")
	_ = failureOf(t, err)
	// A name that only a proxy could reach.
	_, err = ollama.New(ollama.Options{BaseURL: "http://ollama.invalid"}).Embed(t.Context(), 1, rag.Line, []string{"a"})
	_ = failureOf(t, err)
	if elsewhere.Load() != 0 {
		t.Error("a line went somewhere else")
	}
}

func TestTheTextNeverReachesAnError(t *testing.T) {
	for _, status := range []int{200, 400, 404, 500, 503} {
		srv := serve(t, func(w http.ResponseWriter, _ *http.Request) {
			w.WriteHeader(status)
			_, _ = io.WriteString(w, `{"error":"cannot embed `+secretText+`"}`)
		})
		_, err := embed(t, srv, rag.Line, secretText)
		if f := failureOf(t, err); strings.Contains(f.Error()+f.Reason, "Zanzibar") {
			t.Errorf("status %d: error leaks: %v", status, err)
		}
	}
}
