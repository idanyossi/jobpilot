// Package config loads and validates runtime configuration from environment variables.
package config

import (
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

// Config holds everything the API server needs to start.
type Config struct {
	Addr        string // e.g. ":8080"
	DatabaseURL string // postgres://...
	MasterKey   []byte // 32 bytes, used to encrypt user secrets
	CORSOrigins []string

	// SignupAllowlist holds the only emails that may create an account,
	// lowercased. Signup stays invite-only until the deploy milestone.
	SignupAllowlist []string
	// CookieSecure sets the Secure flag on the session cookie. It is on unless
	// turned off for plain-http local development.
	CookieSecure bool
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
	}

	var errs []error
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
