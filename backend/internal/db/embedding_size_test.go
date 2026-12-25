package db

import (
	"context"
	"crypto/rand"
	"fmt"
	"io/fs"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/idanyossi/jobpilot/backend/internal/rag"
	"github.com/idanyossi/jobpilot/backend/internal/testdb"
)

// emptyDatabase makes a database of its own for a test, and drops it after.
func emptyDatabase(t *testing.T) *pgxpool.Pool {
	t.Helper()
	ctx := context.Background()
	admin, err := Connect(ctx, testdb.URL(t))
	if err != nil {
		t.Fatal(err)
	}
	name := "migration_test_" + strings.ToLower(rand.Text()[:12])
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatal(err)
	}
	cfg := admin.Config()
	cfg.ConnConfig.Database = name
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		if _, err := admin.Exec(ctx, "DROP DATABASE "+name); err != nil {
			t.Error(err)
		}
		admin.Close()
	})
	return pool
}

// before returns the migrations that come before the named one.
func before(t *testing.T, name string) fs.FS {
	t.Helper()
	paths, err := fs.Glob(migrationsFS, "migrations/*.sql")
	if err != nil {
		t.Fatal(err)
	}
	files := fstest.MapFS{}
	for _, p := range paths {
		if p < "migrations/"+name {
			sql, err := migrationsFS.ReadFile(p)
			if err != nil {
				t.Fatal(err)
			}
			files[p] = &fstest.MapFile{Data: sql}
		}
	}
	return files
}

// A database in use holds vectors of the old size. The migration can't keep
// them, but it must not lose the lines or anything else about them.
func TestTheNewVectorSizeSendsEmbeddedLinesBackToWaiting(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
	defer cancel()
	pool := emptyDatabase(t)
	if _, err := migrate(ctx, pool, before(t, "0006")); err != nil {
		t.Fatal(err)
	}
	old := rag.VectorLiteral(append([]float32{1}, make([]float32, 1535)...))
	if _, err := pool.Exec(ctx, `
		WITH u AS (INSERT INTO users (email, password_hash) VALUES ('tal@example.test', 'x') RETURNING id),
		d AS (INSERT INTO documents (user_id, kind, title, body) SELECT id, 'resume', 'Resume', 'x' FROM u RETURNING id, user_id)
		INSERT INTO experience_lines (document_id, user_id, position, section, text, status, failure, embedding, embedding_model, claim, claimed_until)
		SELECT d.id, d.user_id, l.* FROM d, (VALUES
			(0, 'Skills', 'one', 'embedded', NULL, $1::vector, 'fake', NULL, NULL),
			(1, 'Skills', 'two', 'embedded', NULL, $1::vector, 'text-embedding-3-small', NULL, NULL),
			(2, '', 'three', 'failed', 'a reason', NULL, NULL, NULL, NULL),
			(3, '', 'four', 'pending', NULL, NULL, NULL, 'token', now())) l`, old); err != nil {
		t.Fatal(err)
	}

	applied, err := Migrate(ctx, pool)
	if err != nil || len(applied) == 0 || !strings.HasPrefix(applied[0], "0006") {
		t.Fatalf("applied %v, %v", applied, err)
	}

	rows, err := pool.Query(ctx, `
		SELECT concat_ws('|', position, section, text, status, failure, claim, embedding IS NULL, embedding_model IS NULL)
		FROM experience_lines ORDER BY position`)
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
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	want := []string{"0|Skills|one|pending|t|t", "1|Skills|two|pending|t|t", "2||three|failed|a reason|t|t", "3||four|pending|token|t|t"}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("lines after the migration:\n%q\nwant\n%q", got, want)
	}

	// The column takes vectors of rag.EmbeddingDim, and they are indexed.
	vector := rag.VectorLiteral(append([]float32{1}, make([]float32, rag.EmbeddingDim-1)...))
	if _, err := pool.Exec(ctx, `
		UPDATE experience_lines SET status = 'embedded', embedding = $1::vector, embedding_model = 'm'
		WHERE position = 0`, vector); err != nil {
		t.Errorf("storing a vector of rag.EmbeddingDim: %v", err)
	}
	var index string
	if err := pool.QueryRow(ctx, `
		SELECT indexdef FROM pg_indexes WHERE indexname = 'experience_lines_embedding_hnsw'`).Scan(&index); err != nil ||
		!strings.Contains(index, "hnsw") || !strings.Contains(index, "vector_cosine_ops") {
		t.Errorf("index = %q, %v", index, err)
	}
}
