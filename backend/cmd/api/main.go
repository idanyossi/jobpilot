// Command api runs the JobPilot HTTP API server.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/auth"
	"github.com/idanyossi/jobpilot/backend/internal/config"
	"github.com/idanyossi/jobpilot/backend/internal/db"
	"github.com/idanyossi/jobpilot/backend/internal/experience"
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

	handler, err := server.New(server.Deps{
		DB:           pool,
		Auth:         accounts,
		Experience:   experience.NewStore(pool),
		Logger:       log,
		CORSOrigins:  cfg.CORSOrigins,
		CookieSecure: cfg.CookieSecure,
	})
	if err != nil {
		return err
	}

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}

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
