package server_test

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"testing"

	"github.com/idanyossi/jobpilot/backend/internal/matching"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

// userTables are the tables that hold user data, as the migrations stand. The
// test below fails when a new table appears that is not listed, so whoever
// adds one decides how deleting an account reaches it.
var userTables = []string{
	"users", "sessions", "documents", "experience_lines", "job_postings", "applications", "application_events",
	"matches", "match_requirements", "match_citations",
}

func TestEveryTableOfUserDataIsKnownToTheDeletionTest(t *testing.T) {
	a := newAPI(t, nil)
	rows, err := a.pool.Query(t.Context(), `
		SELECT table_name FROM information_schema.tables
		WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
		  AND table_name <> 'schema_migrations'`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			t.Fatal(err)
		}
		if !slices.Contains(userTables, name) {
			t.Errorf("table %q is new: add it to userTables and owned in account_delete_test.go, and make it ON DELETE CASCADE from users", name)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
}

// owned counts what the user has in each table.
func (a *api) owned(userID int64) map[string]int {
	a.t.Helper()
	queries := map[string]string{
		"users":              `SELECT count(*) FROM users WHERE id = $1`,
		"sessions":           `SELECT count(*) FROM sessions WHERE user_id = $1`,
		"documents":          `SELECT count(*) FROM documents WHERE user_id = $1`,
		"experience_lines":   `SELECT count(*) FROM experience_lines WHERE user_id = $1`,
		"job_postings":       `SELECT count(*) FROM job_postings WHERE user_id = $1`,
		"applications":       `SELECT count(*) FROM applications WHERE user_id = $1`,
		"application_events": `SELECT count(*) FROM application_events e JOIN applications a ON a.id = e.application_id WHERE a.user_id = $1`,
		"matches":            `SELECT count(*) FROM matches WHERE user_id = $1`,
		"match_requirements": `SELECT count(*) FROM match_requirements r JOIN matches m ON m.id = r.match_id WHERE m.user_id = $1`,
		"match_citations":    `SELECT count(*) FROM match_citations c JOIN experience_lines l ON l.id = c.line_id WHERE l.user_id = $1`,
	}
	out := map[string]int{}
	for table, q := range queries {
		var n int
		if err := a.pool.QueryRow(a.t.Context(), q, userID).Scan(&n); err != nil {
			a.t.Fatal(err)
		}
		out[table] = n
	}
	return out
}

func TestDeletingAnAccountRemovesEverythingItOwned(t *testing.T) {
	b := queueing(t)
	a := b.api
	ctx := t.Context()

	// Lines in every state: embedded, failed, and claimed by a worker that is
	// still working on them.
	embedded := doc(b.addDocument("Embedded", "resume", resume))
	a.drain(a.worker(rag.FakeEmbedder{}, 0))
	// A finished match with a cited line.
	b.addMatching("- Query indexes for a checkout API")
	a.drainMatches(matching.FakeModel{})
	failing := &embedder{before: func(context.Context) error { return errors.New("no model") }}
	b.addDocument("Failed", "project", bullets("Failed", 2))
	a.drain(a.worker(failing, 0))
	b.addDocument("Claimed", "project", bullets("Claimed", 3))
	e, called, letGo := stuck("slow")
	finished := make(chan error, 1)
	go func() { finished <- a.worker(e, 0).Drain(ctx) }()
	<-called

	var userID int64
	var email string
	if err := a.pool.QueryRow(ctx, `SELECT d.user_id, u.email FROM documents d JOIN users u ON u.id = d.user_id WHERE d.id = $1`,
		int64(embedded["id"].(float64))).Scan(&userID, &email); err != nil {
		t.Fatal(err)
	}
	// A job posting made through its routes; Applications have no routes yet, so
	// an application and its event are inserted.
	var postingID, applicationID int64
	created := b.addPosting(validPosting())
	expectStatus(t, created, http.StatusCreated)
	postingID = int64(created.body["posting"].(map[string]any)["id"].(float64))
	if err := a.pool.QueryRow(ctx, `INSERT INTO applications (user_id, job_posting_id) VALUES ($1, $2) RETURNING id`,
		userID, postingID).Scan(&applicationID); err != nil {
		t.Fatal(err)
	}
	if _, err := a.pool.Exec(ctx, `INSERT INTO application_events (application_id, to_status, source)
		VALUES ($1, 'applied', 'manual')`, applicationID); err != nil {
		t.Fatal(err)
	}
	b.another(email, password) // a second session

	before := a.owned(userID)
	for _, table := range userTables {
		if before[table] == 0 {
			t.Fatalf("setup: no row in %s: %v", table, before)
		}
	}
	var states []string
	if err := a.pool.QueryRow(ctx, `
		SELECT array_agg(DISTINCT status || CASE WHEN claim IS NULL THEN '' ELSE '+claimed' END)
		FROM experience_lines WHERE user_id = $1`, userID).Scan(&states); err != nil {
		t.Fatal(err)
	}
	if want := []string{"embedded", "failed", "pending+claimed"}; !slices.Equal(states, want) {
		t.Fatalf("line states = %v, want %v", states, want)
	}

	r := b.deleteAccount(password)
	expectStatus(t, r, http.StatusNoContent)
	if c := r.sessionCookie(a.cookie); c == nil || c.MaxAge >= 0 {
		t.Fatalf("the session cookie was not cleared: %v", c)
	}
	expectSignedOut(t, b)
	for table, n := range a.owned(userID) {
		if n != 0 {
			t.Errorf("%s still has %d rows", table, n)
		}
	}
	// Nobody can log in as the account any more.
	expectStatus(t, a.browser().login(email, password), http.StatusUnauthorized)

	// The worker that held the lines finishes without trouble and brings
	// nothing back.
	close(letGo)
	if err := <-finished; err != nil {
		t.Fatalf("worker: %v", err)
	}
	if n := a.owned(userID)["experience_lines"]; n != 0 {
		t.Fatalf("a late result brought %d lines back", n)
	}
}

func TestDeletingAnAccountLeavesOtherUsersAlone(t *testing.T) {
	mine, theirs := newEmail(), newEmail()
	a := newAPI(t, []string{mine, theirs})
	me, them := a.browser(), a.browser()
	expectStatus(t, me.signup(mine, password), http.StatusOK)
	expectStatus(t, them.signup(theirs, password), http.StatusOK)
	d := doc(them.addDocument("Resume", "resume", resume))
	me.addDocument("Mine", "resume", resume)

	expectStatus(t, me.deleteAccount(password), http.StatusNoContent)

	expectSignedIn(t, them, theirs)
	them.get(d)
}
