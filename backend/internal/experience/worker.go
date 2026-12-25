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
	// worker is gone. It is long because a local model may have to be loaded
	// first: seconds as a rule, over a minute the very first time.
	embedTimeout = 3 * time.Minute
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
	// Settled, when set, is called each time a batch has ended, so that
	// whoever waits for a user's lines can look again. It must not block.
	Settled func()
}

// Worker embeds the Experience lines waiting in a Store's queue. Any number of
// Workers, in one process or several, can share a database.
type Worker struct {
	store    *Store
	embedder rag.Embedder
	log      *slog.Logger
	batch    int
	now      func() time.Time
	settled  func()
}

// NewWorker builds a Worker. Nothing happens until Run or Drain is called.
func NewWorker(store *Store, embedder rag.Embedder, o WorkerOptions) *Worker {
	w := &Worker{store: store, embedder: embedder, log: o.Logger, batch: o.BatchSize, now: o.Now, settled: o.Settled}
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
// An embedder that fails is not an error here: its lines are marked failed,
// or only the line at fault when that can be told.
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
		if w.settled != nil {
			w.settled()
		}
	}
}

// process embeds one claimed batch and stores what came of it.
//
// When a text seems to be at fault, it embeds the lines again one by one, so
// that one bad line doesn't fail the lines that happen to share its batch,
// now and on every retry. The whole batch shares one time limit.
func (w *Worker) process(ctx context.Context, b batch) error {
	limited, cancel := context.WithTimeout(ctx, embedTimeout)
	defer cancel()

	vectors, err := w.embed(limited, b)
	if len(b.ids) == 1 || !blamesText(err) {
		return w.settle(ctx, b, vectors, err)
	}
	for i := range b.ids {
		line := b.line(i)
		vectors, err := w.embed(limited, line)
		if err != nil && !blamesText(err) {
			// The model itself failed: the lines left would fail too.
			return w.settle(ctx, b.from(i), nil, err)
		}
		if err := w.settle(ctx, line, vectors, err); err != nil {
			return errors.Join(err, w.letGo(ctx, b.from(i+1)))
		}
	}
	return nil
}

// blamesText reports an embedder's error that one of the texts caused.
func blamesText(err error) bool {
	var failure *rag.Failure
	return errors.As(err, &failure) && failure.BadText
}

// settle stores what came of embedding a batch: vectors, or embedErr.
func (w *Worker) settle(ctx context.Context, b batch, vectors [][]float32, embedErr error) error {
	// Even when ctx has just been cancelled, record the outcome: finished
	// work isn't thrown away, and unfinished lines don't stay claimed.
	storing, cancel := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancel()

	switch {
	case embedErr == nil:
		return w.store.storeVectors(storing, b, w.embedder.Model(), vectors)
	case ctx.Err() != nil:
		// Stopped by us, not failed by the embedder.
		return errors.Join(ctx.Err(), w.store.release(storing, b))
	default:
		w.log.ErrorContext(ctx, "embedding failed",
			"model", w.embedder.Model(), "user_id", b.userID, "lines", len(b.ids), "err", embedErr)
		return w.store.storeFailure(storing, b, reasonFor(embedErr))
	}
}

// letGo leaves a batch's lines waiting again, even when ctx is cancelled.
func (w *Worker) letGo(ctx context.Context, b batch) error {
	if len(b.ids) == 0 {
		return nil
	}
	storing, cancel := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancel()
	return w.store.release(storing, b)
}

func (w *Worker) embed(ctx context.Context, b batch) ([][]float32, error) {
	vectors, err := w.embedder.Embed(ctx, b.userID, rag.Line, b.texts)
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
