// Command api runs the JobPilot HTTP API server.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/aikey"
	"github.com/idanyossi/jobpilot/backend/internal/auth"
	"github.com/idanyossi/jobpilot/backend/internal/config"
	"github.com/idanyossi/jobpilot/backend/internal/db"
	"github.com/idanyossi/jobpilot/backend/internal/embedders"
	"github.com/idanyossi/jobpilot/backend/internal/experience"
	"github.com/idanyossi/jobpilot/backend/internal/matching"
	"github.com/idanyossi/jobpilot/backend/internal/models"
	"github.com/idanyossi/jobpilot/backend/internal/postings"
	"github.com/idanyossi/jobpilot/backend/internal/secrets"
	"github.com/idanyossi/jobpilot/backend/internal/server"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(log); err != nil {
		log.Error("fatal", "err", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	applied, err := db.Migrate(ctx, pool)
	if err != nil {
		return err
	}
	if len(applied) > 0 {
		log.Info("migrations applied", "files", applied)
	}

	accounts, err := auth.NewService(pool, auth.Options{SignupAllowlist: cfg.SignupAllowlist})
	if err != nil {
		return err
	}
	if len(cfg.SignupAllowlist) == 0 {
		log.Warn("JOBPILOT_SIGNUP_ALLOWLIST is empty: nobody can sign up")
	}
	if !cfg.CookieSecure {
		log.Warn("JOBPILOT_COOKIE_SECURE is false: the session cookie can travel over plain http; use this only for local development")
	}

	box, err := secrets.New(cfg.MasterKey)
	if err != nil {
		return err
	}
	keys := aikey.NewStore(pool, box,
		aikey.NewOpenAIVerifier(nil, aikey.OpenAIBaseURL, 10*time.Second))

	lines := experience.NewStore(pool)
	// One embedder for lines and searches: only vectors of the same model can
	// be compared (ADR-0003).
	embedder, err := embedders.New(cfg.Embedder, embedders.Deps{Keys: keys, OllamaURL: cfg.OllamaURL})
	if err != nil {
		return err
	}
	log.Info("embedder", "name", cfg.Embedder, "model", embedder.Model())
	if cfg.Embedder == embedders.Fake {
		log.Warn("using the fake embedder: its vectors carry no meaning")
	}
	search := experience.NewSearcher(lines, embedder)

	model, err := models.New(cfg.Matcher)
	if err != nil {
		return err
	}
	log.Info("matcher", "name", cfg.Matcher, "model", model.Name())
	if cfg.Matcher == models.Fake {
		log.Warn("using the fake matcher: it compares words, and its matches are no real judgement")
	}
	matches := matching.NewStore(pool, embedder.Model())
	matcher := matching.NewWorker(matches, search, model, matching.WorkerOptions{Logger: log})
	// A match waits for its user's lines, so the matcher looks again whenever
	// some have been embedded.
	worker := experience.NewWorker(lines, embedder, experience.WorkerOptions{Logger: log, Settled: matches.Wake})

	handler, err := server.New(server.Deps{
		DB:           pool,
		Auth:         accounts,
		Experience:   lines,
		Postings:     postings.NewStore(pool, matches),
		Matches:      matches,
		AIKey:        keys,
		Search:       search,
		Logger:       log,
		CORSOrigins:  cfg.CORSOrigins,
		CookieSecure: cfg.CookieSecure,
		Limits: server.Limits{
			IPFailures:    cfg.LimitIPFailures,
			EmailFailures: cfg.LimitEmailFailures,
			UserFailures:  cfg.LimitUserFailures,
			Window:        cfg.LimitWindow,
			MaxKeys:       cfg.LimitMaxKeys,
		},
	})
	if err != nil {
		return err
	}

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}

	// The two workers run beside the server until ctx is cancelled, each on
	// its own, so a slow match never holds up embedding. However run returns,
	// it stops them and waits for them before the deferred pool.Close above
	// takes the database away.
	var background sync.WaitGroup
	background.Go(func() { worker.Run(ctx) })
	background.Go(func() { matcher.Run(ctx) })
	defer func() {
		stop()
		background.Wait()
	}()

	errCh := make(chan error, 1)
	go func() {
		log.Info("listening", "addr", cfg.Addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
		log.Info("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(shutdownCtx)
	}
}
