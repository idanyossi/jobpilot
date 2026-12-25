package server_test

import (
	"context"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/experience"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

// These tests replace a document and check which lines are still the same
// lines: the ones a Match will cite by ID.

func (b *browser) replace(d map[string]any, text string) map[string]any {
	b.api.t.Helper()
	r := b.do(http.MethodPut, path(d), map[string]string{"title": "Resume", "kind": "resume", "text": text})
	expectStatus(b.api.t, r, http.StatusOK)
	return doc(r)
}

// vectorIsOf fails unless the line's stored vector is the fake model's vector
// for text, the way the worker embeds it (with the line's section).
func (b *browser) vectorIsOf(l experience.StoredLine, text string) {
	t := b.api.t
	t.Helper()
	v, err := rag.FakeEmbedder{}.Embed(t.Context(), 0, rag.Line, []string{text})
	if err != nil {
		t.Fatal(err)
	}
	var same bool
	err = b.api.pool.QueryRow(t.Context(),
		`SELECT embedding = $2::vector FROM experience_lines WHERE id = $1`, l.ID, rag.VectorLiteral(v[0])).Scan(&same)
	if err != nil || !same {
		t.Fatalf("line %d (%q): vector is not the one for %q (err %v)", l.ID, l.Text, text, err)
	}
}

func ids(ls []experience.StoredLine) []int64 {
	out := make([]int64, len(ls))
	for i, l := range ls {
		out[i] = l.ID
	}
	return out
}

func TestReplacingKeepsUnchangedLinesAndQueuesOnlyTheChangedOne(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", "# Work\n- Alpha one.\n- Bravo two.\n- Charlie three.\n"))
	e := &embedder{model: "old-model"}
	w := b.api.worker(e, 0)
	b.api.drain(w)
	before := b.stored(d).Lines

	d = b.replace(d, "# Work\n- Alpha one.\n- Bravo 2.\n- Charlie three.\n")

	expectProgress(t, d, 1, 2, 0)
	after := b.stored(d).Lines
	if after[0].ID != before[0].ID || after[2].ID != before[2].ID {
		t.Errorf("IDs %v, want the first and last of %v kept", ids(after), ids(before))
	}
	if after[1].ID == before[1].ID || after[1].Status != experience.StatusPending {
		t.Errorf("the changed line = %+v, want a new, pending line", after[1])
	}
	for _, i := range []int{0, 2} {
		if after[i].Status != experience.StatusEmbedded || after[i].Model != "old-model" {
			t.Errorf("kept line %d = %+v, want it embedded by old-model still", i, after[i])
		}
		b.vectorIsOf(after[i], "Work\n"+after[i].Text)
	}
	b.api.drain(w)
	if got := e.seen(); len(got) != 4 || got[3] != "Work\nBravo 2." {
		t.Errorf("embedded %q: want 3 lines, then only the changed one", got)
	}
}

func TestReplacingAChangedSectionMakesNewLines(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", "# Acme\n- Built it.\n"))
	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
	before := b.stored(d).Lines

	d = b.replace(d, "# Acme Corp\n- Built it.\n")

	if after := b.stored(d).Lines; after[0].ID == before[0].ID {
		t.Error("a line under another heading kept its ID")
	}
	expectProgress(t, d, 1, 0, 0)
}

func TestReorderedAndRepeatedLinesKeepTheirIDsInOrder(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", "- Alpha.\n- Twin.\n- Bravo.\n- Twin.\n- Twin.\n"))
	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
	before := b.stored(d).Lines // Alpha, Twin#1, Bravo, Twin#2, Twin#3

	// Reordered, one Twin gone, one Bravo new.
	d = b.replace(d, "- Bravo.\n- Twin.\n- Alpha.\n- Twin.\n- Bravo.\n")

	after := b.stored(d).Lines
	want := []int64{before[2].ID, before[1].ID, before[0].ID, before[3].ID}
	if got := ids(after)[:4]; !slices.Equal(got, want) {
		t.Errorf("IDs %v, want %v: repeated lines match one to one, in order", ids(after), want)
	}
	if slices.Contains(want, after[4].ID) || after[4].Status != experience.StatusPending {
		t.Errorf("the second Bravo = %+v, want a new, pending line", after[4])
	}
	for i, l := range after {
		if l.Position != i {
			t.Errorf("line %d has position %d", i, l.Position)
		}
	}
	expectProgress(t, d, 1, 4, 0)

	// Fewer repeats than before: the later ones go.
	d = b.replace(d, "- Twin.\n")
	if got := b.stored(d).Lines; len(got) != 1 || got[0].ID != before[1].ID {
		t.Errorf("lines %+v, want only the first Twin, kept", got)
	}
}

func TestReplacingQueuesUnchangedFailedLinesAgain(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", "- Alpha.\n- Bravo.\n"))
	b.api.drain(b.api.worker(&embedder{refuse: "Bravo"}, 0))
	expectProgress(t, b.get(d), 0, 1, 1)
	before := b.stored(d).Lines

	d = b.replace(d, "- Bravo.\n- Alpha.\n")

	expectProgress(t, d, 1, 1, 0)
	after := b.stored(d).Lines
	if after[0].ID != before[1].ID || after[0].Status != experience.StatusPending || after[0].Failure != "" {
		t.Errorf("the failed line = %+v, want it kept, pending, and without its failure", after[0])
	}
	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
	expectProgress(t, b.get(d), 0, 2, 0)
}

func TestReplacingWithTheSameTextChangesNoLine(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", resume))
	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
	before := b.stored(d).Lines
	d = b.replace(d, resume)
	expectProgress(t, d, 0, 3, 0)
	if got := b.stored(d).Lines; !slices.Equal(ids(got), ids(before)) {
		t.Errorf("IDs %v, want %v", ids(got), ids(before))
	}
}

// The worker holds three lines at the embedder while the user replaces the
// document: one line is kept and moved, one is deleted, one is changed. The
// kept line gets its vector, the deleted one's is dropped, and the changed
// one is a new line that gets its own.
func TestAReplaceWhileAWorkerHoldsKeptMovedAndDeletedLines(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", "- Alpha one.\n- Bravo two.\n- Charlie three.\n"))
	old := b.stored(d).Lines
	replaced := false
	e := &embedder{before: func(context.Context) error {
		if !replaced {
			replaced = true
			// Charlie is kept and moves to 0, Alpha to 1; Bravo is gone;
			// Delta is new.
			b.replace(d, "- Charlie three.\n- Alpha one.\n- Delta four.\n")
		}
		return nil
	}}
	w := b.api.worker(e, 0)

	b.api.drain(w)

	after := b.stored(d).Lines
	if len(after) != 3 || after[0].ID != old[2].ID || after[1].ID != old[0].ID {
		t.Fatalf("lines %+v, want Charlie and Alpha kept (IDs %v)", after, ids(old))
	}
	for _, l := range after {
		if l.Status != experience.StatusEmbedded {
			t.Errorf("line %q is %s", l.Text, l.Status)
		}
		b.vectorIsOf(l, l.Text)
	}
	if got := e.seen(); len(got) != 4 || got[3] != "Delta four." {
		t.Errorf("embedded %q: want the 3 old lines, then only Delta", got)
	}
	var orphans int
	if err := b.api.pool.QueryRow(t.Context(),
		`SELECT count(*) FROM experience_lines WHERE id = $1`, old[1].ID).Scan(&orphans); err != nil || orphans != 0 {
		t.Errorf("the deleted line is still stored (%d, %v)", orphans, err)
	}
}

// A changed line gets a new ID, so the claim on its old row can't deliver the
// old text's vector to it; and a line moved onto the old line's position keeps
// the right vector for its own text.
func TestAReplaceThatRewritesEveryLineWhileAWorkerHoldsThem(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", "- Alpha one.\n- Bravo two.\n"))
	replaced := false
	e := &embedder{before: func(context.Context) error {
		if !replaced {
			replaced = true
			b.replace(d, "- Zulu nine.\n- Yankee eight.\n")
		}
		return nil
	}}

	b.api.drain(b.api.worker(e, 0))

	for _, l := range b.stored(d).Lines {
		if l.Status != experience.StatusEmbedded {
			t.Errorf("line %q is %s", l.Text, l.Status)
		}
		b.vectorIsOf(l, l.Text)
	}
}

// Replaces and workers run at once, on one document, many times. Nothing may
// deadlock, and every embedded line's vector must be its own text's.
func TestReplacesAndWorkersRunningTogetherNeitherDeadlockNorMixUpVectors(t *testing.T) {
	b := queueing(t)
	d := doc(b.addDocument("Resume", "resume", "- One.\n- Two.\n- Three.\n- Four.\n"))
	texts := []string{
		"- One.\n- Two.\n- Three.\n- Four.\n",
		"- Four.\n- Three.\n- Two.\n- One.\n",
		"- Two.\n- Two.\n- Five.\n- One.\n",
		"- Six.\n- One.\n",
	}
	ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
	defer cancel()

	var wg sync.WaitGroup
	errs := make(chan error, 64)
	for range 3 {
		wg.Go(func() {
			w := b.api.worker(rag.FakeEmbedder{}, 2)
			for range 15 {
				if err := w.Drain(ctx); err != nil {
					errs <- err
					return
				}
			}
		})
	}
	for i := range 2 {
		wg.Go(func() {
			for j := range 15 {
				if _, err := b.api.store.Replace(ctx, b.ownerOf(d), int64(d["id"].(float64)),
					experience.Draft{Title: "Resume", Kind: "resume", Text: texts[(i+j)%len(texts)]}); err != nil {
					errs <- err
					return
				}
			}
		})
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		t.Fatal(err)
	}

	b.api.drain(b.api.worker(rag.FakeEmbedder{}, 0))
	got := b.stored(d)
	for _, l := range got.Lines {
		if l.Status != experience.StatusEmbedded {
			t.Errorf("line %q is %s", l.Text, l.Status)
		}
		b.vectorIsOf(l, l.Text)
	}
}

func (b *browser) ownerOf(d map[string]any) int64 {
	t := b.api.t
	t.Helper()
	var userID int64
	if err := b.api.pool.QueryRow(t.Context(), `SELECT user_id FROM documents WHERE id = $1`, int64(d["id"].(float64))).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	return userID
}
