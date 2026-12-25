// Package config loads and validates runtime configuration from environment variables.
package config

import (
	"encoding/base64"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

// Config holds everything the API server needs to start.
type Config struct {
	Addr        string // e.g. ":8080"
	DatabaseURL string // postgres://...
	MasterKey   []byte // 32 bytes, used to encrypt user secrets
	CORSOrigins []string

	// Embedder names the instance's one embedding model (ADR-0003). Which
	// names exist is up to internal/embedders, which stops startup on an
	// unknown one.
	Embedder string
	// OllamaURL is where Ollama listens, for the "ollama" embedder. Every
	// line and search goes there, so it should be this machine.
	OllamaURL string

	// SignupAllowlist holds the only emails that may create an account,
	// lowercased. Signup stays invite-only until the deploy milestone.
	SignupAllowlist []string
	// CookieSecure sets the Secure flag on the session cookie. It is on unless
	// turned off for plain-http local development.
	CookieSecure bool

	// Rate limits on failed password attempts (in memory, one instance).
	// The defaults are strict; the full-stack browser tests raise them.
	LimitIPFailures    int           // per IP address, per window
	LimitEmailFailures int           // per email, per window
	LimitUserFailures  int           // per signed-in user at Settings, per window
	LimitWindow        time.Duration // how long failures count
	LimitMaxKeys       int           // most addresses, emails and users each limit remembers
}

// Load reads configuration from the environment and validates it.
// If a .env file exists in the working directory or its parent, its values are
// used for variables that are not already set in the real environment.
func Load() (Config, error) {
	for _, p := range []string{".env", "../.env"} {
		if err := loadDotEnv(p); err == nil {
			break
		}
	}

	cfg := Config{
		Addr:            getenv("JOBPILOT_ADDR", ":8080"),
		DatabaseURL:     os.Getenv("DATABASE_URL"),
		CORSOrigins:     splitCSV(getenv("JOBPILOT_CORS_ORIGINS", "http://localhost:5173")),
		SignupAllowlist: splitCSV(strings.ToLower(os.Getenv("JOBPILOT_SIGNUP_ALLOWLIST"))),
		CookieSecure:    true,
		Embedder:        strings.ToLower(strings.TrimSpace(getenv("JOBPILOT_EMBEDDER", "ollama"))),
		OllamaURL:       strings.TrimSpace(getenv("JOBPILOT_OLLAMA_URL", "http://127.0.0.1:11434")),
	}

	var errs []error
	positive := func(name string, def int) int {
		raw := os.Getenv(name)
		if raw == "" {
			return def
		}
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 {
			errs = append(errs, fmt.Errorf("%s must be a whole number of at least 1, got %q", name, raw))
			return def
		}
		return n
	}
	cfg.LimitIPFailures = positive("JOBPILOT_LIMIT_IP_FAILURES", 20)
	cfg.LimitEmailFailures = positive("JOBPILOT_LIMIT_EMAIL_FAILURES", 5)
	cfg.LimitUserFailures = positive("JOBPILOT_LIMIT_USER_FAILURES", 5)
	cfg.LimitMaxKeys = positive("JOBPILOT_LIMIT_MAX_KEYS", 10_000)
	cfg.LimitWindow = 15 * time.Minute
	if raw := os.Getenv("JOBPILOT_LIMIT_WINDOW"); raw != "" {
		d, err := time.ParseDuration(raw)
		if err != nil || d < time.Second {
			errs = append(errs, fmt.Errorf("JOBPILOT_LIMIT_WINDOW must be a duration of at least 1s, like 15m, got %q", raw))
		} else {
			cfg.LimitWindow = d
		}
	}
	if raw := os.Getenv("JOBPILOT_COOKIE_SECURE"); raw != "" {
		secure, err := strconv.ParseBool(raw)
		if err != nil {
			errs = append(errs, fmt.Errorf("JOBPILOT_COOKIE_SECURE must be true or false, got %q", raw))
		}
		// A value that doesn't parse leaves the cookie Secure (fail closed).
		cfg.CookieSecure = secure || err != nil
	}
	if cfg.DatabaseURL == "" {
		errs = append(errs, errors.New("DATABASE_URL is required"))
	}

	if u, err := url.Parse(cfg.OllamaURL); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		errs = append(errs, errors.New("JOBPILOT_OLLAMA_URL must be an address like http://127.0.0.1:11434"))
	}

	rawKey := os.Getenv("JOBPILOT_MASTER_KEY")
	if rawKey == "" {
		errs = append(errs, errors.New("JOBPILOT_MASTER_KEY is required (32 random bytes, base64)"))
	} else {
		key, err := base64.StdEncoding.DecodeString(rawKey)
		switch {
		case err != nil:
			errs = append(errs, fmt.Errorf("JOBPILOT_MASTER_KEY is not valid base64: %w", err))
		case len(key) != 32:
			errs = append(errs, fmt.Errorf("JOBPILOT_MASTER_KEY must decode to 32 bytes, got %d", len(key)))
		default:
			cfg.MasterKey = key
		}
	}

	return cfg, errors.Join(errs...)
}

func getenv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func splitCSV(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if p := strings.TrimSpace(part); p != "" {
			out = append(out, p)
		}
	}
	return out
}
