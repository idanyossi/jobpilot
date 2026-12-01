// Package testdb is the shared helper for tests that need a real Postgres.
package testdb

import (
	"os"
	"testing"
)

// URL returns DATABASE_URL for an integration test. When it is unset the test
// is skipped locally, but fails when CI is set, so a CI run can never pass
// by silently skipping its database tests.
func URL(t testing.TB) string {
	t.Helper()
	url := os.Getenv("DATABASE_URL")
	if url != "" {
		return url
	}
	if os.Getenv("CI") != "" {
		t.Fatal("DATABASE_URL is not set but CI is: database tests must not be skipped in CI")
	}
	t.Skip("DATABASE_URL not set; skipping integration test")
	return ""
}
