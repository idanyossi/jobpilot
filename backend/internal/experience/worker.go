package experience

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

const (
	// DefaultBatchSize is how many lines go to the embedder in one call:
	// about a page of a resume.
	DefaultBatchSize = 32

	// embedTimeout bounds one call to the embedder. claimFor must be longer,
	// with room to store the result, so a claim runs out only when its
	// worker is gone.
	embedTimeout = 2 * time.Minute
	claimFor     = 5 * time.Minute

	// settleTimeout bounds storing one batch's result.
	settleTimeout = 5 * time.Second

	// pollEvery is how often an idle worker looks for work it wasn't told
	// about: a crashed worker's lines once their claim runs out, or lines
	// left waiting when the database failed.
	pollEvery = 30 * time.Second
)

// What the user reads when the embedder gave no reason of its own
// (see rag.Failure).
const reasonUnknown = "The model that processes your lines didn’t answer as expected. Try again in a few minutes."

// WorkerOptions are a Worker's settings. The zero value works.
type WorkerOptions struct {
	Logger    *slog.Logger     // default: slog.Default()
	BatchSize int              // default: DefaultBatchSize
	Now       func() time.Time // default: time.Now; tests move it by hand
}

// Worker embeds the Experience lines waiting in a Store's queue. Any number of
// Workers, in one process or several, can share a database.
type Worker struct {
	store    *Store
	embedder rag.Embedder
	log      *slog.Logger
	batch    int
	now      func() time.Time
}

// NewWorker builds a Worker. Nothing happens until Run or Drain is called.
func NewWorker(store *Store, embedder rag.Embedder, o WorkerOptions) *Worker {
	w := &Worker{store: store, embedder: embedder, log: o.Logger, batch: o.BatchSize, now: o.Now}
	if w.log == nil {
		w.log = slog.Default()
	}
	if w.batch <= 0 {
		w.batch = DefaultBatchSize
	}
	if w.now == nil {
		w.now = time.Now
	}
	return w
}

// Run processes lines as they are queued, until ctx is cancelled. It returns
// once it has let go of any lines it had claimed, so a caller that waits for
// it can then close the database.
func (w *Worker) Run(ctx context.Context) {
	poll := time.NewTicker(pollEvery)
	defer poll.Stop()
	for {
		if err := w.Drain(ctx); err != nil && ctx.Err() == nil {
			w.log.ErrorContext(ctx, "embedding queue", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-w.store.queued:
		case <-poll.C:
		}
	}
}

// Drain processes every line that is waiting, then returns. Lines another
// worker has claimed are that worker's, and may still be in progress.
//
// An embedder that fails is not an error here: its lines are marked failed.
// Drain returns an error when it can't reach the queue, or when ctx is
// cancelled, and then leaves the lines it had claimed waiting.
func (w *Worker) Drain(ctx context.Context) error {
	for {
		now := w.now()
		b, err := w.store.claim(ctx, now, now.Add(claimFor), w.batch)
		if err != nil {
			return err
		}
		if len(b.ids) == 0 {
			return nil
		}
		if err := w.process(ctx, b); err != nil {
			return err
		}
	}
}

// process embeds one claimed batch and stores what came of it.
func (w *Worker) process(ctx context.Context, b batch) error {
	vectors, embedErr := w.embed(ctx, b)

	// Even when ctx has just been cancelled, record the outcome: finished
	// work isn't thrown away, and unfinished lines don't stay claimed.
	settle, cancel := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancel()

	switch {
	case embedErr == nil:
		return w.store.storeVectors(settle, b, w.embedder.Model(), vectors)
	case ctx.Err() != nil:
		// Stopped by us, not failed by the embedder.
		return errors.Join(ctx.Err(), w.store.release(settle, b))
	default:
		w.log.ErrorContext(ctx, "embedding failed",
			"model", w.embedder.Model(), "user_id", b.userID, "lines", len(b.ids), "err", embedErr)
		return w.store.storeFailure(settle, b, reasonFor(embedErr))
	}
}

func (w *Worker) embed(ctx context.Context, b batch) ([][]float32, error) {
	ctx, cancel := context.WithTimeout(ctx, embedTimeout)
	defer cancel()
	vectors, err := w.embedder.Embed(ctx, b.userID, b.texts)
	if err != nil {
		return nil, err
	}
	return vectors, rag.CheckVectors(vectors, len(b.texts))
}

// reasonFor is the sentence the user reads about an embedder's error.
func reasonFor(err error) string {
	var failure *rag.Failure
	if errors.As(err, &failure) && failure.Reason != "" {
		return failure.Reason
	}
	return reasonUnknown
}
