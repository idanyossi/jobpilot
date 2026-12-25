// Package server wires HTTP routes, middleware, and handlers.
package server

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
)

// Pinger is the subset of the DB pool the health check needs.
// Keeping it an interface lets tests run without Postgres.
type Pinger interface {
	Ping(ctx context.Context) error
}

// Deps are the server's dependencies.
type Deps struct {
	DB         Pinger
	Auth       Authenticator
	Experience ExperienceStore
	Search     ExperienceSearcher
	Postings   PostingStore
	Matches    MatchStore
	AIKey      KeyStore
	Logger     *slog.Logger
	// CORSOrigins may call the API from another origin. They are also
	// trusted by the CSRF check.
	CORSOrigins []string
	// CookieSecure sets Secure on the session cookie; off only for local http.
	CookieSecure bool
	// Limits are the rate limits on wrong passwords. The zero value turns
	// them off; the API's config always sets them.
	Limits Limits
}

// New builds the HTTP handler. It fails only on a malformed CORS origin.
func New(d Deps) (http.Handler, error) {
	csrf, err := sameOrigin(d.CORSOrigins)
	if err != nil {
		return nil, err
	}
	accounts := authRoutes{auth: d.Auth, log: d.Logger, secure: d.CookieSecure, limits: newLimiters(d.Limits)}
	aiKey := keyRoutes{store: d.AIKey, log: accounts}
	experience := experienceRoutes{store: d.Experience, search: d.Search, log: d.Logger}
	postings := postingRoutes{store: d.Postings, matches: d.Matches, log: d.Logger}

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(requestLogger(d.Logger))
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   d.CORSOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type", "Authorization"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Route("/api", func(r chi.Router) {
		// Answers carry who is signed in, so no cache may keep them.
		r.Use(middleware.NoCache)
		r.Use(csrf)
		r.Get("/health", healthHandler(d.DB))

		r.Group(func(r chi.Router) {
			r.Use(accounts.loadSession)
			r.Post("/auth/signup", accounts.signup)
			r.Post("/auth/login", accounts.login)
			r.Post("/auth/logout", accounts.logout)
			r.Get("/auth/session", accounts.session)

			// Routes for signed-in users only; later tickets add theirs here.
			r.Group(func(r chi.Router) {
				r.Use(requireUser)
				accounts.mountAccount(r)
				aiKey.mount(r)
				experience.mount(r)
				postings.mount(r)
			})
		})
	})
	return r, nil
}

func healthHandler(db Pinger) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		status, code := "ok", http.StatusOK
		if err := db.Ping(ctx); err != nil {
			status, code = "db_unavailable", http.StatusServiceUnavailable
		}
		writeJSON(w, code, map[string]string{"status": status})
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func requestLogger(log *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			start := time.Now()
			next.ServeHTTP(ww, r)
			log.Info("http",
				"method", r.Method,
				"path", r.URL.Path,
				"status", ww.Status(),
				"duration_ms", time.Since(start).Milliseconds(),
				"request_id", middleware.GetReqID(r.Context()),
			)
		})
	}
}
