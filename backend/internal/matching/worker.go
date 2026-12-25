package matching

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/experience"
	"github.com/idanyossi/jobpilot/backend/internal/llm"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

const (
	// answerTimeout bounds one call to the model. A local one may have to be
	// loaded first, and writes a long answer slowly.
	answerTimeout = 3 * time.Minute
	// matchTimeout bounds one whole match: several calls, some of them
	// repeated. A match usually takes about a minute on a local model.
	// claimFor must be longer, with room to store the result, so a claim runs
	// out only when its worker is gone.
	matchTimeout = 10 * time.Minute
	claimFor     = 12 * time.Minute

	// settleTimeout bounds storing one match's outcome.
	settleTimeout = 5 * time.Second

	// pollEvery is how often an idle worker looks for work it wasn't told
	// about, such as a crashed worker's match once its claim runs out.
	pollEvery = 30 * time.Second
)

// What the user reads when the model gave no reason of its own.
const (
	reasonUnknown   = "The model that works out matches didn’t answer as expected. Try again in a few minutes."
	reasonTooSlow   = "Working out this match took too long. Try again when the computer that runs JobPilot is less busy."
	reasonBadAnswer = "The model’s answers couldn’t be used, even after asking again. Try again, or check that the text is a job posting."
)

// Searcher finds a user's Experience lines (experience.Searcher).
type Searcher interface {
	SearchAll(ctx context.Context, userID int64, queries []string, limit int) ([][]experience.Result, error)
}

// WorkerOptions are a Worker's settings. The zero value works.
type WorkerOptions struct {
	Logger *slog.Logger     // default: slog.Default()
	Now    func() time.Time // default: time.Now; tests move it by hand
}

// Worker works out the matches waiting in a Store's queue, one at a time. Any
// number of Workers, in one process or several, can share a database.
type Worker struct {
	store  *Store
	search Searcher
	model  llm.Model
	log    *slog.Logger
	now    func() time.Time
}

// NewWorker builds a Worker. Nothing happens until Run or Drain is called.
func NewWorker(store *Store, search Searcher, model llm.Model, o WorkerOptions) *Worker {
	w := &Worker{store: store, search: search, model: model, log: o.Logger, now: o.Now}
	if w.log == nil {
		w.log = slog.Default()
	}
	if w.now == nil {
		w.now = time.Now
	}
	return w
}

// Run works out matches as they become ready to, until ctx is cancelled. It
// returns once it has let go of any match it had claimed, so a caller that
// waits for it can then close the database.
func (w *Worker) Run(ctx context.Context) {
	poll := time.NewTicker(pollEvery)
	defer poll.Stop()
	for {
		if err := w.Drain(ctx); err != nil && ctx.Err() == nil {
			w.log.ErrorContext(ctx, "match queue", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-w.store.queued:
		case <-poll.C:
		}
	}
}

// Drain works out every match that can be now, then returns. Matches another
// worker has claimed, and those whose user's lines aren't ready, stay waiting.
//
// A model that fails is not an error here: its match is marked failed. Drain
// returns an error when it can't reach the queue, or when ctx is cancelled,
// and then leaves the match it had claimed waiting.
func (w *Worker) Drain(ctx context.Context) error {
	for {
		now := w.now()
		j, ok, err := w.store.claim(ctx, now, now.Add(claimFor))
		if err != nil || !ok {
			return err
		}
		if err := w.process(ctx, j); err != nil {
			return err
		}
	}
}

// process works out one claimed match and stores what came of it.
func (w *Worker) process(ctx context.Context, j job) error {
	limited, cancel := context.WithTimeout(ctx, matchTimeout)
	defer cancel()
	reqs, err := w.judge(limited, j)

	// Even when ctx has just been cancelled, record the outcome: finished
	// work isn't thrown away, and an unfinished match doesn't stay claimed.
	storing, cancelStoring := context.WithTimeout(context.WithoutCancel(ctx), settleTimeout)
	defer cancelStoring()
	switch {
	case err == nil:
		return w.store.storeResult(storing, j, w.model.Name(), reqs, w.now())
	case ctx.Err() != nil:
		// Stopped by us, not failed by the model.
		return errors.Join(ctx.Err(), w.store.release(storing, j))
	default:
		// IDs only: the texts, and what the model wrote, stay out of logs.
		w.log.ErrorContext(ctx, "match failed", "model", w.model.Name(),
			"user_id", j.userID, "job_posting_id", j.postingID, "err", err)
		return w.store.storeFailure(storing, j, reasonFor(err))
	}
}

// reasonFor is the sentence the user reads about an error.
func reasonFor(err error) string {
	var model *llm.Failure
	var embedder *rag.Failure
	switch {
	case errors.As(err, &model) && model.Reason != "":
		return model.Reason
	case errors.As(err, &embedder) && embedder.Reason != "":
		return embedder.Reason
	case errors.Is(err, errBadAnswer):
		return reasonBadAnswer
	case errors.Is(err, context.DeadlineExceeded):
		return reasonTooSlow
	}
	return reasonUnknown
}
