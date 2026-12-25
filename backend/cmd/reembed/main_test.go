package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"fmt"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/idanyossi/jobpilot/backend/internal/db"
	"github.com/idanyossi/jobpilot/backend/internal/experience"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
	"github.com/idanyossi/jobpilot/backend/internal/testdb"
)

// own makes a database for this test alone and points DATABASE_URL at it:
// the command changes every line in its database, which would disturb the
// tests of other packages that share the CI one. It sets the same environment
// an operator would, and leaves out the master key, which the command must
// not ask for.
func own(t *testing.T) *pgxpool.Pool {
	t.Helper()
	ctx := context.Background()
	admin, err := db.Connect(ctx, testdb.URL(t))
	if err != nil {
		t.Fatal(err)
	}
	name := "reembed_test_" + strings.ToLower(rand.Text()[:12])
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	u, err := url.Parse(testdb.URL(t))
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	pool, err := db.Connect(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		if _, err := admin.Exec(ctx, "DROP DATABASE "+name+" WITH (FORCE)"); err != nil {
			t.Error(err)
		}
		admin.Close()
	})
	if _, err := db.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	t.Setenv("DATABASE_URL", u.String())
	t.Setenv("JOBPILOT_EMBEDDER", "fake")
	t.Setenv("JOBPILOT_MASTER_KEY", "")
	return pool
}

func vector() string { return rag.VectorLiteral(append([]float32{1}, make([]float32, 1023)...)) }

// states lists "text:status:model" for every line, in order.
func states(t *testing.T, pool *pgxpool.Pool) string {
	t.Helper()
	rows, err := pool.Query(context.Background(), `
		SELECT text || ':' || status || ':' || coalesce(embedding_model, '-') FROM experience_lines ORDER BY id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var all []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatal(err)
		}
		all = append(all, s)
	}
	return strings.Join(all, " ")
}

func TestRequeuesOnlyLinesOfAnotherModelAndIsSafeToRepeat(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
	defer cancel()
	pool := own(t)
	if _, err := pool.Exec(ctx, `
		WITH u AS (INSERT INTO users (email, password_hash) VALUES ('tal@example.test', 'x') RETURNING id),
		d AS (INSERT INTO documents (user_id, kind, title, body) SELECT id, 'resume', 'Resume', 'x' FROM u RETURNING id, user_id)
		INSERT INTO experience_lines (document_id, user_id, position, text, status, failure, embedding, embedding_model)
		SELECT d.id, d.user_id, l.* FROM d, (VALUES
			(0, 'same', 'embedded', NULL, $1::vector, 'fake'),
			(1, 'old', 'embedded', NULL, $1::vector, 'qwen3-embedding:0.6b'),
			(2, 'older', 'embedded', NULL, $1::vector, 'text-embedding-3-small'),
			(3, 'broken', 'failed', 'a reason', NULL, NULL),
			(4, 'waiting', 'pending', NULL, NULL, NULL)) l`, vector()); err != nil {
		t.Fatal(err)
	}

	var out bytes.Buffer
	if err := run(ctx, &out); err != nil {
		t.Fatal(err)
	}
	want := "same:embedded:fake old:pending:- older:pending:- broken:failed:- waiting:pending:-"
	if got := states(t, pool); got != want {
		t.Fatalf("lines\n got %s\nwant %s", got, want)
	}
	for _, s := range []string{"Queued 2 lines", "fake", "30 seconds", "1 failed lines were left alone"} {
		if !strings.Contains(out.String(), s) {
			t.Errorf("output lacks %q:\n%s", s, out.String())
		}
	}

	// Nothing is left to change, and nothing changes.
	out.Reset()
	if err := run(ctx, &out); err != nil {
		t.Fatal(err)
	}
	if got := states(t, pool); got != want {
		t.Fatalf("second run changed the lines: %s", got)
	}
	if !strings.Contains(out.String(), "Nothing to do") {
		t.Errorf("second run said: %s", out.String())
	}

	// The worker then embeds what was queued, with the configured model.
	worker := experience.NewWorker(experience.NewStore(pool), rag.FakeEmbedder{}, experience.WorkerOptions{})
	if err := worker.Drain(ctx); err != nil {
		t.Fatal(err)
	}
	if got, want := states(t, pool), "same:embedded:fake old:embedded:fake older:embedded:fake broken:failed:- waiting:embedded:fake"; got != want {
		t.Fatalf("after the worker\n got %s\nwant %s", got, want)
	}
}

func TestStopsOnABadSetting(t *testing.T) {
	own(t)
	t.Setenv("JOBPILOT_EMBEDDER", "nope")
	err := run(t.Context(), &bytes.Buffer{})
	if err == nil || !strings.Contains(err.Error(), "not a known embedder") {
		t.Fatalf("got %v", err)
	}
}

// Replacing and deleting documents, and a worker storing vectors, all run
// while the command changes the same lines. Each of them locks the same rows
// in the same order, so none deadlocks and all finish.
func TestRunsBesideUsersAndAWorker(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 90*time.Second)
	defer cancel()
	pool := own(t)
	store := experience.NewStore(pool)

	var userID int64
	if err := pool.QueryRow(ctx, `INSERT INTO users (email, password_hash) VALUES ('tal@example.test', 'x') RETURNING id`).Scan(&userID); err != nil {
		t.Fatal(err)
	}
	text := "Skills\n" + strings.Repeat("a line of experience\n", 30)
	var ids []int64
	for i := range 40 {
		d, err := store.Create(ctx, userID, experience.Draft{Title: fmt.Sprint("Doc ", i), Kind: "resume", Text: text})
		if err != nil {
			t.Fatal(err)
		}
		ids = append(ids, d.ID)
	}
	other := &experienceModel{model: "other"}
	if err := experience.NewWorker(store, other, experience.WorkerOptions{}).Drain(ctx); err != nil {
		t.Fatal(err)
	}

	var wg sync.WaitGroup
	errs := make(chan error, 100)
	wg.Go(func() { errs <- run(ctx, &bytes.Buffer{}) })
	wg.Go(func() {
		errs <- experience.NewWorker(store, rag.FakeEmbedder{}, experience.WorkerOptions{BatchSize: 5}).Drain(ctx)
	})
	for i, id := range ids {
		wg.Go(func() {
			switch i % 3 {
			case 0:
				_, err := store.Replace(ctx, userID, id, experience.Draft{Title: "New", Kind: "resume", Text: "Skills\nGo"})
				errs <- err
			case 1:
				errs <- store.Delete(ctx, userID, id)
			default:
				_, err := store.Retry(ctx, userID, id)
				errs <- err
			}
		})
	}
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}

	// Whatever the order, a last run and a last drain leave every line current.
	if err := run(ctx, &bytes.Buffer{}); err != nil {
		t.Fatal(err)
	}
	if err := experience.NewWorker(store, rag.FakeEmbedder{}, experience.WorkerOptions{}).Drain(ctx); err != nil {
		t.Fatal(err)
	}
	var wrong int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM experience_lines WHERE embedding_model IS DISTINCT FROM 'fake'`).Scan(&wrong); err != nil {
		t.Fatal(err)
	}
	if wrong != 0 {
		t.Fatalf("%d lines are not embedded by the configured model", wrong)
	}
}

// experienceModel embeds like the fake one under another model name.
type experienceModel struct{ model string }

func (e *experienceModel) Model() string { return e.model }
func (e *experienceModel) Embed(ctx context.Context, u int64, p rag.Purpose, texts []string) ([][]float32, error) {
	return rag.FakeEmbedder{}.Embed(ctx, u, p, texts)
}
