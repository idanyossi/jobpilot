package testdb

import "testing"

func TestURLReturnsDatabaseURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://example")
	t.Setenv("CI", "")
	if got := URL(t); got != "postgres://example" {
		t.Fatalf("URL = %q", got)
	}
}
