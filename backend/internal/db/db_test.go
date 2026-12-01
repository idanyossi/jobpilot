package db

import (
	"context"
	"os"
	"testing"
	"time"
)

// Integration test: runs only when DATABASE_URL points at a Postgres with pgvector
// (docker compose locally, a service container in CI).
func TestMigrateIsIdempotent(t *testing.T) {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Skip("DATABASE_URL not set; skipping integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	if _, err := Migrate(ctx, pool); err != nil {
		t.Fatalf("first migrate: %v", err)
	}
	again, err := Migrate(ctx, pool)
	if err != nil {
		t.Fatalf("second migrate: %v", err)
	}
	if len(again) != 0 {
		t.Fatalf("second run re-applied %v", again)
	}

	// pgvector works: cosine distance between identical vectors is 0.
	var d float64
	if err := pool.QueryRow(ctx, `SELECT '[1,0,0]'::vector <=> '[1,0,0]'::vector`).Scan(&d); err != nil {
		t.Fatal(err)
	}
	if d != 0 {
		t.Fatalf("distance = %v, want 0", d)
	}
}
