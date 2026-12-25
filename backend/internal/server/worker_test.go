package server_test

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/experience"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

// These tests add documents through the API, let a worker process what is
// waiting (Drain), and read the outcome through the API. Nothing sleeps:
// tests wait on channels, and move the worker's clock by hand.

// embedder is a fake whose behaviour a test chooses. It remembers every text
// it was given, and for which user.
type embedder struct {
	model string
	// before runs first in every call; its error is the call's error.
	before func(ctx context.Context) error
	// answer replaces the fake vectors, when set.
	answer func(texts []string) [][]float32
	// refuse is a text the model can't take: a call with it fails whole.
	refuse string

	mu       sync.Mutex
	texts    []string
	users    []int64       // one per call
	purposes []rag.Purpose // one per call
}

func (e *embedder) Model() string {
	if e.model == "" {
		return "fake"
	}
	return e.model
}

func (e *embedder) Embed(ctx context.Context, userID int64, purpose rag.Purpose, texts []string) ([][]float32, error) {
	e.mu.Lock()
	e.texts = append(e.texts, texts...)
	e.users = append(e.users, userID)
	e.purposes = append(e.purposes, purpose)
	e.mu.Unlock()
	if e.before != nil {
		if err := e.before(ctx); err != nil {
			return nil, err
		}
	}
	if e.refuse != "" && slices.ContainsFunc(texts, func(s string) bool { return strings.Contains(s, e.refuse) }) {
		return nil, &rag.Failure{Reason: "This line is too long.", Err: errors.New("status 400"), BadText: true}
	}
	if e.answer != nil {
		return e.answer(texts), nil
	}
	return rag.FakeEmbedder{}.Embed(ctx, userID, purpose, texts)
}

func (e *embedder) seen() []string {
	e.mu.Lock()
	defer e.mu.Unlock()
	return slices.Clone(e.texts)
}

func (a *api) worker(e rag.Embedder, batch int) *experience.Worker {
	return experience.NewWorker(a.store, e, experience.WorkerOptions{
		Logger: slog.New(slog.NewTextHandler(io.Discard, nil)), BatchSize: batch, Now: a.clock.Now,
	})
}

func (a *api) drain(w *experience.Worker) {
	a.t.Helper()
	if err := w.Drain(a.t.Context()); err != nil {
		a.t.Fatal(err)
	}
}

// queueing returns a browser signed in as a new user, with an empty queue:
// the database is shared, so lines other tests left waiting go first.
func queueing(t *testing.T) *browser {
	t.Helper()
	b := signedIn(t)
	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
	return b
}

func (b *browser) get(d map[string]any) map[string]any {
	b.api.t.Helper()
	r := b.do(http.MethodGet, path(d), nil)
	expectStatus(b.api.t, r, http.StatusOK)
	return doc(r)
}

func expectProgress(t *testing.T, d map[string]any, pending, embedded, failed float64) {
	t.Helper()
	got, _ := d["lineStatus"].(map[string]any)
	if got["pending"] != pending || got["embedded"] != embedded || got["failed"] != failed {
		t.Fatalf("lineStatus = %v, want %v pending, %v embedded, %v failed", got, pending, embedded, failed)
	}
}

// stored reads the document as the store has it, which also says the model
// behind each vector; the API doesn't.
func (b *browser) stored(d map[string]any) experience.Document {
	t := b.api.t
	t.Helper()
	var userID int64
	id := int64(d["id"].(float64))
	if err := b.api.pool.QueryRow(t.Context(), `SELECT user_id FROM documents WHERE id = $1`, id).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	out, err := b.api.store.Get(t.Context(), userID, id)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// bullets is a document of n one-line bullets, each naming the document.
func bullets(name string, n int) string {
	var s strings.Builder
	for i := range n {
		fmt.Fprintf(&s, "- %s shipped feature number %d.\n", name, i)
	}
	return s.String()
}

func TestAddedLinesAreEmbeddedWithTheirHeadingAndModel(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	expectProgress(t, d, 3, 0, 0)
	e := &embedder{model: "test-model"}

	b.api.drain(b.api.worker(e, 0))

	expectProgress(t, b.get(d), 0, 3, 0)
	want := []string{
		kettleby + "\nCut checkout API latency from 900 ms to 180 ms with query indexes.",
		kettleby + "\nLed a team of 4 engineers through the move to six Go services.",
		"Skills\nGo, PostgreSQL, Kafka",
	}
	if got := e.seen(); !slices.Equal(got, want) {
		t.Errorf("embedded %q, want %q", got, want)
	}
	for _, l := range b.stored(d).Lines {
		if l.Model != "test-model" {
			t.Errorf("line %d: model = %q", l.Position, l.Model)
		}
	}
}

func TestALineWithNoHeadingIsEmbeddedAlone(t *testing.T) {
	b := queueing(t)
	b.addDocument("Pantry Planner", "project", "Built a meal planner in Go.")
	e := &embedder{}

	b.api.drain(b.api.worker(e, 0))

	if got := e.seen(); !slices.Equal(got, []string{"Built a meal planner in Go."}) {
		t.Errorf("embedded %q", got)
	}
}

func TestReplacingADocumentQueuesItsNewLines(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	e := &embedder{}
	w := b.api.worker(e, 0)
	b.api.drain(w)

	r := b.do(http.MethodPut, path(d), map[string]string{"title": "Resume", "kind": "resume", "text": "- Kubernetes"})
	expectStatus(t, r, http.StatusOK)
	expectProgress(t, doc(r), 1, 0, 0)
	b.api.drain(w)

	expectProgress(t, b.get(d), 0, 1, 0)
	if got := e.seen(); len(got) != 4 || got[3] != "Kubernetes" {
		t.Errorf("embedded %q, want the 3 old lines, then only the new one", got)
	}
}

func TestAReplaceWhileItsLinesAreBeingEmbeddedWins(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	// The replace happens while the old lines are at the embedder. It isn't
	// blocked by the worker, and the old vectors have nowhere to go.
	replaced := false
	e := &embedder{before: func(context.Context) error {
		if !replaced {
			replaced = true
			expectStatus(t, b.do(http.MethodPut, path(d),
				map[string]string{"title": "Resume", "kind": "resume", "text": "- Kubernetes"}), http.StatusOK)
		}
		return nil
	}}

	b.api.drain(b.api.worker(e, 0))

	after := b.get(d)
	expectProgress(t, after, 0, 1, 0)
	if got := lines(t, after); got[0].Text != "Kubernetes" {
		t.Errorf("lines = %+v", got)
	}
}

func TestAFailingEmbedderMarksLinesFailedAndRetryQueuesThem(t *testing.T) {
	const reason = "The local model isn’t running. Start it, then try again."
	cases := []struct {
		name       string
		embedder   *embedder
		wantReason string
	}{
		{"with a reason for the user",
			&embedder{before: func(context.Context) error {
				return fmt.Errorf("embed: %w", &rag.Failure{Reason: reason, Err: errors.New("dial tcp 10.0.0.7:11434")})
			}}, reason},
		{"with an internal error",
			&embedder{before: func(context.Context) error { return errors.New("dial tcp 10.0.0.7:11434: refused") }},
			"The model that processes your lines didn’t answer as expected."},
		{"with too few vectors",
			&embedder{answer: func([]string) [][]float32 { return nil }}, "didn’t answer as expected"},
		{"with vectors of another model's length",
			&embedder{answer: func(texts []string) [][]float32 {
				return slices.Repeat([][]float32{{1, 0, 0}}, len(texts))
			}}, "didn’t answer as expected"},
		{"with a number that isn't finite",
			&embedder{answer: func(texts []string) [][]float32 {
				v := make([]float32, rag.EmbeddingDim)
				v[7] = float32(math.NaN())
				return slices.Repeat([][]float32{v}, len(texts))
			}}, "didn’t answer as expected"},
		{"with vectors of zeros, which have no direction",
			&embedder{answer: func(texts []string) [][]float32 {
				return slices.Repeat([][]float32{make([]float32, rag.EmbeddingDim)}, len(texts))
			}}, "didn’t answer as expected"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b := queueing(t)
			d := doc(b.addDocument("Resume", "resume", resume))

			b.api.drain(b.api.worker(tc.embedder, 0))

			failed := b.get(d)
			expectProgress(t, failed, 0, 0, 3)
			for _, raw := range failed["lines"].([]any) {
				got, _ := raw.(map[string]any)["failure"].(string)
				if !strings.Contains(got, tc.wantReason) || strings.Contains(got, "10.0.0.7") {
					t.Errorf("failure = %q, want %q and no internals", got, tc.wantReason)
				}
			}
			// A failed line isn't tried again by itself.
			calls := len(tc.embedder.seen())
			b.api.drain(b.api.worker(tc.embedder, 0))
			if len(tc.embedder.seen()) != calls {
				t.Error("failed lines were embedded again without a retry")
			}

			r := b.do(http.MethodPost, path(d)+"/retry", nil)
			expectStatus(t, r, http.StatusOK)
			expectProgress(t, doc(r), 3, 0, 0)
			if strings.Contains(r.raw, `"failure"`) {
				t.Errorf("a queued line still has a failure: %s", r.raw)
			}
			b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
			expectProgress(t, b.get(d), 0, 3, 0)
		})
	}
}

func TestOneBadLineDoesNotFailTheLinesItSharesABatchWith(t *testing.T) {
	nan := func(texts []string) [][]float32 {
		vectors, _ := rag.FakeEmbedder{}.Embed(t.Context(), 0, rag.Line, texts)
		for i, text := range texts {
			if strings.Contains(text, "latency") {
				vectors[i][0] = float32(math.NaN())
			}
		}
		return vectors
	}
	for _, tc := range []struct {
		name     string
		embedder *embedder
		want     string
	}{
		{"refused by the model", &embedder{refuse: "latency"}, "This line is too long."},
		{"with a vector that can't be stored", &embedder{answer: nan}, "didn’t answer as expected"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := queueing(t)
			d := doc(b.addDocument("Resume", "resume", resume))
			w := b.api.worker(tc.embedder, 0)

			// The first time, and again on every retry.
			for range 2 {
				b.api.drain(w)

				after := b.get(d)
				expectProgress(t, after, 0, 2, 1)
				for _, raw := range after["lines"].([]any) {
					line := raw.(map[string]any)
					failure, _ := line["failure"].(string)
					if bad := strings.Contains(line["text"].(string), "latency"); bad != strings.Contains(failure, tc.want) {
						t.Errorf("%q: failure = %q", line["text"], failure)
					}
				}
				expectStatus(t, b.do(http.MethodPost, path(d)+"/retry", nil), http.StatusOK)
			}
			b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
			expectProgress(t, b.get(d), 0, 3, 0)
		})
	}
}

// Only a text at fault is worth trying the others alone for. When the model
// goes away meanwhile, the lines left fail at once with that reason.
func TestAModelThatStopsWhileLinesAreTriedAloneFailsTheRest(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	calls := 0
	e := &embedder{refuse: "latency", before: func(context.Context) error {
		if calls++; calls > 2 { // the batch, then its first line alone
			return &rag.Failure{Reason: "The local model isn’t running.", Err: errors.New("refused")}
		}
		return nil
	}}

	b.api.drain(b.api.worker(e, 0))

	after := b.get(d)
	expectProgress(t, after, 0, 0, 3)
	var got []string
	for _, raw := range after["lines"].([]any) {
		got = append(got, raw.(map[string]any)["failure"].(string))
	}
	if want := []string{"This line is too long.", "The local model isn’t running.", "The local model isn’t running."}; !slices.Equal(got, want) {
		t.Errorf("failures = %q, want %q", got, want)
	}
	if calls != 3 {
		t.Errorf("%d calls, want 3: a model that is gone was asked again", calls)
	}
}

func TestShutdownWhileLinesAreTriedAloneLetsGoOfTheRest(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	ctx, shutdown := context.WithCancel(t.Context())
	calls := 0
	e := &embedder{refuse: "Kafka", before: func(ctx context.Context) error {
		if calls++; calls == 3 { // the batch, a line, and now the second line
			shutdown()
			return ctx.Err()
		}
		return nil
	}}

	if err := b.api.worker(e, 0).Drain(ctx); !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v", err)
	}

	expectProgress(t, b.get(d), 2, 1, 0)
	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0)) // claimable at once
	expectProgress(t, b.get(d), 0, 3, 0)
}

func TestTheEmbedderIsToldLinesFromSearches(t *testing.T) {
	e := &embedder{}
	b := searching(t, 1, options{searchWith: e})[0]
	b.add("Resume", resume)
	b.api.drain(b.api.worker(e, 0))
	b.results(query)

	if want := []rag.Purpose{rag.Line, rag.Query}; !slices.Equal(e.purposes, want) {
		t.Errorf("purposes = %v, want %v", e.purposes, want)
	}
}

func TestRetryLeavesProcessedLinesAlone(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))

	r := b.do(http.MethodPost, path(d)+"/retry", nil)

	expectStatus(t, r, http.StatusOK)
	expectProgress(t, doc(r), 0, 3, 0)
}

func TestRetryingAnotherUsersDocumentIsNotFound(t *testing.T) {
	owner, other := newEmail(), newEmail()
	a := newAPI(t, []string{owner, other})
	a.drain(a.worker(rag.FakeEmbedder{}, 0))
	ownerB, otherB := a.browser(), a.browser()
	expectStatus(t, ownerB.signup(owner, password), http.StatusOK)
	expectStatus(t, otherB.signup(other, password), http.StatusOK)
	d := doc(ownerB.addDocument("Resume", "resume", resume))
	a.drain(a.worker(&embedder{before: func(context.Context) error { return errors.New("down") }}, 0))

	r := otherB.do(http.MethodPost, path(d)+"/retry", nil)

	expectStatus(t, r, http.StatusNotFound)
	expectProgress(t, ownerB.get(d), 0, 0, 3)
	expectStatus(t, a.browser().do(http.MethodPost, path(d)+"/retry", nil), http.StatusUnauthorized)
}

// Many workers drain one queue at once, in small batches so that they keep
// competing for the same rows. Every line is embedded exactly once.
func TestConcurrentWorkersNeverProcessTheSameLine(t *testing.T) {
	emails := []string{newEmail(), newEmail(), newEmail()}
	a := newAPI(t, emails)
	a.drain(a.worker(rag.FakeEmbedder{}, 0))
	const perUser, workers = 100, 8
	browsers := make([]*browser, len(emails))
	docs := make([]map[string]any, len(emails))
	for i, email := range emails {
		browsers[i] = a.browser()
		expectStatus(t, browsers[i].signup(email, password), http.StatusOK)
		docs[i] = doc(browsers[i].addDocument("Resume", "resume", bullets(fmt.Sprintf("User%d", i), perUser)))
	}

	e := &embedder{answer: func(texts []string) [][]float32 {
		// A batch is one user's: a hosted model would use that user's key.
		for _, text := range texts {
			if text[:5] != texts[0][:5] {
				t.Errorf("one batch has lines of two users: %q", texts)
			}
		}
		vectors, _ := rag.FakeEmbedder{}.Embed(t.Context(), 0, rag.Line, texts)
		return vectors
	}}
	start := make(chan struct{})
	errs := make(chan error, workers)
	for range workers {
		w := a.worker(e, 3)
		go func() {
			<-start
			errs <- w.Drain(t.Context())
		}()
	}
	close(start)
	for range workers {
		if err := <-errs; err != nil {
			t.Error(err)
		}
	}

	times := map[string]int{}
	for _, text := range e.seen() {
		times[text]++
	}
	if len(times) != perUser*len(emails) {
		t.Errorf("%d different lines embedded, want %d", len(times), perUser*len(emails))
	}
	for text, n := range times {
		if n != 1 {
			t.Errorf("%q was embedded %d times", text, n)
		}
	}
	for i := range docs {
		expectProgress(t, browsers[i].get(docs[i]), 0, perUser, 0)
	}
}

// A row another transaction holds is passed over, not waited for.
func TestAWorkerDoesNotWaitForALockedLine(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	first := lines(t, d)[0]
	tx, err := b.api.pool.Begin(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if _, err := tx.Exec(t.Context(), `SELECT 1 FROM experience_lines WHERE id = $1 FOR UPDATE`, int64(first.ID)); err != nil {
		t.Fatal(err)
	}
	// Without SKIP LOCKED, Drain would wait here for as long as tx is open.
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	w := b.api.worker(rag.FakeEmbedder{}, 0)
	if err := w.Drain(ctx); err != nil {
		t.Fatalf("drain with a locked line: %v", err)
	}
	expectProgress(t, b.get(d), 1, 2, 0)

	if err := tx.Rollback(t.Context()); err != nil {
		t.Fatal(err)
	}
	b.api.drain(w)
	expectProgress(t, b.get(d), 0, 3, 0)
}

// stuck returns an embedder that says when it was called, then waits until
// its context is cancelled or the test lets it go.
func stuck(model string) (e *embedder, called, letGo chan struct{}) {
	called, letGo = make(chan struct{}, 1), make(chan struct{})
	return &embedder{model: model, before: func(ctx context.Context) error {
		called <- struct{}{}
		select {
		case <-letGo:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}}, called, letGo
}

func TestACrashedWorkersLinesCanBeClaimedAgain(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	// This worker claims the lines, and to everyone else it has crashed: it
	// says nothing more until long after its claim has run out.
	e, called, letGo := stuck("late")
	crashed := make(chan error, 1)
	go func() { crashed <- b.api.worker(e, 0).Drain(t.Context()) }()
	<-called
	next := b.api.worker(&embedder{model: "next"}, 0)

	b.api.drain(next)
	expectProgress(t, b.get(d), 3, 0, 0) // still claimed

	b.api.clock.Advance(10 * time.Minute)
	b.api.drain(next)
	expectProgress(t, b.get(d), 0, 3, 0)

	// If it was only slow, its late result doesn't replace the newer one.
	close(letGo)
	if err := <-crashed; err != nil {
		t.Fatal(err)
	}
	for _, l := range b.stored(d).Lines {
		if l.Model != "next" {
			t.Errorf("line %d: model = %q, want the second worker's", l.Position, l.Model)
		}
	}
}

func TestShutdownLetsGoOfClaimedLines(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	e, called, _ := stuck("stopped")
	ctx, shutdown := context.WithCancel(t.Context())
	stopped := make(chan struct{})
	go func() {
		b.api.worker(e, 0).Run(ctx)
		close(stopped)
	}()
	<-called

	shutdown()
	<-stopped // a worker that ignored the shutdown would hang the test here

	// Not failed, and claimable at once: the clock hasn't moved.
	expectProgress(t, b.get(d), 3, 0, 0)
	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
	expectProgress(t, b.get(d), 0, 3, 0)
}

// A new document wakes a running worker, which would otherwise look again only
// after half a minute.
func TestARunningWorkerPicksUpNewDocuments(t *testing.T) {
	b := queueing(t)
	called := make(chan struct{})
	e := &embedder{before: func(context.Context) error { called <- struct{}{}; return nil }}
	ctx, shutdown := context.WithCancel(t.Context())
	defer shutdown()
	stopped := make(chan struct{})
	go func() {
		b.api.worker(e, 0).Run(ctx)
		close(stopped)
	}()

	var d map[string]any
	for _, title := range []string{"First", "Second"} {
		d = doc(b.addDocument(title, "resume", "- "+title))
		select {
		case <-called:
		case <-time.After(15 * time.Second): // only reached when it fails
			t.Fatalf("%s: the worker wasn't woken", title)
		}
	}

	// Lines already embedded when the worker is stopped are still stored.
	shutdown()
	<-stopped
	expectProgress(t, b.get(d), 0, 1, 0)
}
