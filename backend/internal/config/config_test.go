package config

import (
	"encoding/base64"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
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
	if !cfg.CookieSecure {
		t.Fatal("the session cookie must be Secure unless turned off")
	}
}

func TestLoadSignupAllowlistAndCookieSecure(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JOBPILOT_MASTER_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	t.Setenv("JOBPILOT_SIGNUP_ALLOWLIST", " Tal@Example.com ,dana@example.com,")
	t.Setenv("JOBPILOT_COOKIE_SECURE", "false")

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"tal@example.com", "dana@example.com"}
	if strings.Join(cfg.SignupAllowlist, " ") != strings.Join(want, " ") {
		t.Fatalf("allowlist = %q, want %q", cfg.SignupAllowlist, want)
	}
	if cfg.CookieSecure {
		t.Fatal("JOBPILOT_COOKIE_SECURE=false should turn Secure off")
	}

	t.Setenv("JOBPILOT_COOKIE_SECURE", "nope")
	cfg, err = Load()
	if err == nil || !strings.Contains(err.Error(), "JOBPILOT_COOKIE_SECURE") {
		t.Fatalf("expected an error for a bad JOBPILOT_COOKIE_SECURE, got %v", err)
	}
	if !cfg.CookieSecure {
		t.Fatal("a bad value must leave the cookie Secure")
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

func TestLoadRateLimits(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JOBPILOT_MASTER_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))

	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.LimitIPFailures != 20 || cfg.LimitEmailFailures != 5 || cfg.LimitUserFailures != 5 ||
		cfg.LimitWindow != 15*time.Minute || cfg.LimitMaxKeys != 10_000 {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}

	t.Setenv("JOBPILOT_LIMIT_EMAIL_FAILURES", "50")
	t.Setenv("JOBPILOT_LIMIT_WINDOW", "30s")
	cfg, err = Load()
	if err != nil || cfg.LimitEmailFailures != 50 || cfg.LimitWindow != 30*time.Second {
		t.Fatalf("overrides not read: %+v, %v", cfg, err)
	}

	t.Setenv("JOBPILOT_LIMIT_IP_FAILURES", "0")
	t.Setenv("JOBPILOT_LIMIT_WINDOW", "soon")
	_, err = Load()
	if err == nil || !strings.Contains(err.Error(), "JOBPILOT_LIMIT_IP_FAILURES") || !strings.Contains(err.Error(), "JOBPILOT_LIMIT_WINDOW") {
		t.Fatalf("expected errors for both bad values, got %v", err)
	}
}

func TestLoadOllamaURL(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JOBPILOT_MASTER_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	for set, want := range map[string]string{
		"":                                  "http://127.0.0.1:11434",
		"http://host.docker.internal:11434": "http://host.docker.internal:11434",
	} {
		t.Setenv("JOBPILOT_OLLAMA_URL", set)
		if cfg, err := Load(); err != nil || cfg.OllamaURL != want {
			t.Errorf("JOBPILOT_OLLAMA_URL=%q: got %q, %v; want %q", set, cfg.OllamaURL, err, want)
		}
	}
	for _, bad := range []string{"localhost:11434", "127.0.0.1", "ftp://127.0.0.1"} {
		t.Setenv("JOBPILOT_OLLAMA_URL", bad)
		if _, err := Load(); err == nil || !strings.Contains(err.Error(), "JOBPILOT_OLLAMA_URL") {
			t.Errorf("JOBPILOT_OLLAMA_URL=%q: err = %v", bad, err)
		}
	}
}

func TestLoadMatcher(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JOBPILOT_MASTER_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	for set, want := range map[string]string{"": "fake", " Fake ": "fake", "other": "other"} {
		t.Setenv("JOBPILOT_MATCHER", set)
		if cfg, err := Load(); err != nil || cfg.Matcher != want {
			t.Errorf("JOBPILOT_MATCHER=%q: got %q, %v; want %q", set, cfg.Matcher, err, want)
		}
	}
}

func TestLoadEmbedder(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JOBPILOT_MASTER_KEY", base64.StdEncoding.EncodeToString(make([]byte, 32)))
	for set, want := range map[string]string{"": "ollama", "fake": "fake", "openai": "openai", " OpenAI ": "openai"} {
		t.Setenv("JOBPILOT_EMBEDDER", set)
		cfg, err := Load()
		if err != nil || cfg.Embedder != want {
			t.Errorf("JOBPILOT_EMBEDDER=%q: got %q, %v; want %q", set, cfg.Embedder, err, want)
		}
	}
}

func TestLoadEmbeddingNeedsOnlyTheDatabase(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://x")
	t.Setenv("JOBPILOT_MASTER_KEY", "")
	t.Setenv("JOBPILOT_EMBEDDER", " Fake ")

	cfg, err := LoadEmbedding()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.DatabaseURL != "postgres://x" || cfg.Embedder != "fake" || cfg.OllamaURL == "" {
		t.Fatalf("unexpected config: %+v", cfg)
	}

	t.Setenv("DATABASE_URL", "")
	t.Setenv("JOBPILOT_OLLAMA_URL", "not a url")
	_, err = LoadEmbedding()
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") || !strings.Contains(err.Error(), "JOBPILOT_OLLAMA_URL") {
		t.Fatalf("want both problems reported, got %v", err)
	}
}
