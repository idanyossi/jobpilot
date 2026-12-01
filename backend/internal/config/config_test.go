package config

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLoadValid(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JOBPILOT_MASTER_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	t.Setenv("JOBPILOT_CORS_ORIGINS", "http://a, http://b")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Addr != ":8080" || len(cfg.MasterKey) != 32 || len(cfg.CORSOrigins) != 2 {
		t.Fatalf("unexpected config: %+v", cfg)
	}
}

func TestLoadReportsAllErrors(t *testing.T) {
	t.Setenv("DATABASE_URL", "")
	t.Setenv("JOBPILOT_MASTER_KEY", base64.StdEncoding.EncodeToString([]byte("short")))
	t.Chdir(t.TempDir()) // make sure no real .env is picked up

	_, err := Load()
	if err == nil {
		t.Fatal("expected error")
	}
	msg := err.Error()
	if !strings.Contains(msg, "DATABASE_URL") || !strings.Contains(msg, "32 bytes") {
		t.Fatalf("missing errors in %q", msg)
	}
}

func TestDotEnvDoesNotOverride(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, ".env")
	if err := os.WriteFile(path, []byte("# comment\nJP_TEST_A=\"from-file\"\nJP_TEST_B=file\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("JP_TEST_B", "from-env")
	_ = os.Unsetenv("JP_TEST_A")
	t.Cleanup(func() { _ = os.Unsetenv("JP_TEST_A") })

	if err := loadDotEnv(path); err != nil {
		t.Fatal(err)
	}
	if got := os.Getenv("JP_TEST_A"); got != "from-file" {
		t.Fatalf("JP_TEST_A = %q", got)
	}
	if got := os.Getenv("JP_TEST_B"); got != "from-env" {
		t.Fatalf("JP_TEST_B = %q", got)
	}
}
