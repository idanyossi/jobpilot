package db

import (
	"strings"
	"testing"
	"time"

	"context"
)

// A database in use may already hold rows in `jobs`, linked documents, and
// applications. The migration keeps each posting's text, keeps applications
// pointing at the same rows, and only drops what nothing used.
func TestJobPostingsMigrationKeepsWhatADatabaseHolds(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
	defer cancel()
	pool := emptyDatabase(t)
	if _, err := migrate(ctx, pool, before(t, "0007")); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `
		WITH u AS (INSERT INTO users (email, password_hash) VALUES ('tal@example.test', 'x') RETURNING id),
		d AS (INSERT INTO documents (user_id, kind, title, body)
			SELECT id, 'job_posting', 'Ad', 'Build billing services.' FROM u RETURNING id, user_id),
		r AS (INSERT INTO documents (user_id, kind, title, body)
			SELECT id, 'resume', 'Resume', 'Go.' FROM u RETURNING id),
		j AS (INSERT INTO jobs (user_id, document_id, company, title, url, match_score)
			SELECT user_id, id, 'Kettleby Freight', 'Backend Engineer', 'javascript:alert(1)', 80 FROM d RETURNING id, user_id),
		j2 AS (INSERT INTO jobs (user_id, company, title, url)
			SELECT user_id, 'Pantry Planner', 'Frontend', 'https://pantry.example/job' FROM j RETURNING id)
		INSERT INTO applications (user_id, job_id) SELECT user_id, id FROM j`); err != nil {
		t.Fatal(err)
	}

	applied, err := Migrate(ctx, pool)
	if err != nil || len(applied) == 0 || !strings.HasPrefix(applied[0], "0007") {
		t.Fatalf("applied %v, %v", applied, err)
	}

	rows, err := pool.Query(ctx, `
		SELECT concat_ws('|', p.company, p.title, coalesce(p.url, '-'), p.text, a.id IS NOT NULL)
		FROM job_postings p LEFT JOIN applications a ON a.job_posting_id = p.id
		ORDER BY p.id`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var got []string
	for rows.Next() {
		var s string
		if err := rows.Scan(&s); err != nil {
			t.Fatal(err)
		}
		got = append(got, s)
	}
	want := []string{
		"Kettleby Freight|Backend Engineer|-|Build billing services.|t", // text from its document; the unsafe link is dropped
		"Pantry Planner|Frontend|https://pantry.example/job||f",
	}
	if strings.Join(got, "\n") != strings.Join(want, "\n") {
		t.Fatalf("postings:\n%s\nwant:\n%s", strings.Join(got, "\n"), strings.Join(want, "\n"))
	}

	var documents int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM documents`).Scan(&documents); err != nil || documents != 1 {
		t.Fatalf("documents = %d, %v; only the resume should be left", documents, err)
	}
	// What the migration set up holds on from now on.
	if _, err := pool.Exec(ctx, `INSERT INTO documents (user_id, kind, title, body) SELECT id, 'job_posting', 'x', 'x' FROM users`); err == nil {
		t.Fatal("a document of kind job_posting was accepted")
	}
	if _, err := pool.Exec(ctx, `UPDATE job_postings SET url = 'ftp://x.example/'`); err == nil {
		t.Fatal("a link that isn't http or https was accepted")
	}
}
