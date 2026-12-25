// Command reembed queues every Experience line that was embedded by another
// model than this instance's configured one, so the worker embeds it again.
// Run it after changing JOBPILOT_EMBEDDER (ADR-0003); running it twice is safe.
package main

import (
	"context"
	"fmt"
	"io"
	"os"
	"os/signal"
	"strings"
	"syscall"

	"github.com/idanyossi/jobpilot/backend/internal/config"
	"github.com/idanyossi/jobpilot/backend/internal/db"
	"github.com/idanyossi/jobpilot/backend/internal/embedders"
	"github.com/idanyossi/jobpilot/backend/internal/experience"
)

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "reembed:", err)
		stop()
		os.Exit(1)
	}
}

// run does the whole job and tells the operator what happened on out.
func run(ctx context.Context, out io.Writer) error {
	// The API's own settings, minus the ones only the API needs.
	cfg, err := config.LoadEmbedding()
	if err != nil {
		return err
	}
	// Only the model's name is needed, so there is no key store for OpenAI.
	embedder, err := embedders.New(cfg.Embedder, embedders.Deps{OllamaURL: cfg.OllamaURL})
	if err != nil {
		return err
	}
	model := embedder.Model()

	pool, err := db.Connect(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	res, err := experience.NewStore(pool).RequeueOtherModels(ctx, model)
	if err != nil {
		if res.Lines > 0 {
			return fmt.Errorf("stopped after queuing %d lines (running it again continues): %w", res.Lines, err)
		}
		return fmt.Errorf("queuing lines (has the API run its migrations?): %w", err)
	}

	var msg strings.Builder
	if res.Lines == 0 {
		fmt.Fprintf(&msg, "Nothing to do: no embedded line uses a model other than %s.\n", model)
	} else {
		fmt.Fprintf(&msg, "Queued %d lines to be embedded again with %s.\n", res.Lines, model)
		msg.WriteString("A running API takes up to 30 seconds to notice them. It must be running with the same JOBPILOT_EMBEDDER, or it will embed them with its old model again.\n")
	}
	if res.Failed > 0 {
		fmt.Fprintf(&msg, "%d failed lines were left alone: their owners press \"Process again\" on the Experience page.\n", res.Failed)
	}
	_, err = io.WriteString(out, msg.String())
	return err
}
