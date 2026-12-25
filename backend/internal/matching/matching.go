// Package matching owns Matches: how well a Job posting fits its owner's
// Experience, judged per Requirement and scored by code (ADR-0005).
//
//   - queue.go: the matches table as a queue
//   - worker.go: takes waiting matches and works them out
//   - judge.go: the steps of one match, and what the model is asked
//   - fake.go: a model for tests and for running without one
//
// It knows nothing about HTTP. Every read takes the signed-in user's ID and
// touches only that user's rows.
package matching

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// ErrNotFound means the user has no such Job posting.
var ErrNotFound = errors.New("matching: no such job posting for this user")

// Verdict says whether the user's Experience shows a Requirement.
type Verdict string

// The verdicts. Shown and partly shown ones are Match reasons, not shown ones
// are Gaps.
const (
	Shown       Verdict = "shown"
	PartlyShown Verdict = "partly_shown"
	NotShown    Verdict = "not_shown"
)

// Statuses of a match.
const (
	StatusPending = "pending"
	StatusReady   = "ready"
	StatusFailed  = "failed"
)

// Waiting says what a pending match waits for.
type Waiting string

const (
	// ForModel means: it is next in line, or being worked out now.
	ForModel Waiting = "model"
	// ForLines means: some of the user's lines are still waiting to be embedded.
	ForLines Waiting = "lines"
	// ForExperience means: the user has no Experience lines at all.
	ForExperience Waiting = "experience"
	// ForFailedLines means: the user has lines, but none could be embedded.
	ForFailedLines Waiting = "failed_lines"
)

// Match is a Job posting's match as its owner sees it.
type Match struct {
	Status  string
	Waiting Waiting // when pending
	Failure string  // when failed, a sentence for the user

	// The result, when ready.
	Score        *int // nil when the posting has no Requirements
	Model        string
	FinishedAt   *time.Time
	LinesMissed  int // lines that couldn't be searched, because embedding failed
	Requirements []Requirement
}

// Requirement is one thing a posting asks for, with the verdict on it.
type Requirement struct {
	Text     string
	MustHave bool
	Verdict  Verdict
	// Reason is the model's sentence about the cited lines. It is empty for
	// a Gap, and once any of the lines it was written about is deleted.
	Reason string
	// Lines are the cited ones that still exist. Verdicts other than
	// NotShown always start with at least one.
	Lines []CitedLine
}

// CitedLine is an Experience line as it is now, with its document.
type CitedLine struct {
	ID            int64
	Section       string
	Text          string
	DocumentID    int64
	DocumentTitle string
}

// The weights of ADR-0005. A must-have counts three times a nice-to-have.
const (
	mustHaveWeight   = 3
	niceToHaveWeight = 1
)

// score is the weighted share of the Requirements that the Experience shows,
// from 0 to 100, halves rounded up. ok is false when there are no
// Requirements: that is no score, not a score of 0.
func score(reqs []judged) (points int, ok bool) {
	earned, total := 0, 0 // in halves, so that partly shown is a whole number
	for _, r := range reqs {
		weight := niceToHaveWeight
		if r.mustHave {
			weight = mustHaveWeight
		}
		total += 2 * weight
		switch r.verdict {
		case Shown:
			earned += 2 * weight
		case PartlyShown:
			earned += weight
		case NotShown:
		}
	}
	if total == 0 {
		return 0, false
	}
	return (200*earned + total) / (2 * total), true
}

// DB is the part of a pgx pool this package uses.
type DB interface {
	Begin(ctx context.Context) (pgx.Tx, error)
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Store reads and queues matches.
type Store struct {
	db DB
	// embeddingModel is the instance's: only lines it embedded can be found.
	embeddingModel string
	queued         chan struct{} // holds one signal, see Wake
}

// NewStore builds a Store on a pool, for an instance whose embedder is called
// embeddingModel.
func NewStore(db DB, embeddingModel string) *Store {
	return &Store{db: db, embeddingModel: embeddingModel, queued: make(chan struct{}, 1)}
}

// Get returns the match of one of the user's postings.
func (s *Store) Get(ctx context.Context, userID, postingID int64) (Match, error) {
	var m Match
	var id int64
	var lines, pending, usable int
	err := s.db.QueryRow(ctx, `
		SELECT m.id, m.status, coalesce(m.failure, ''), m.score, coalesce(m.model, ''),
			m.finished_at, m.lines_missed, l.total, l.pending, l.usable
		FROM matches m, LATERAL (
			SELECT count(*) AS total,
				count(*) FILTER (WHERE status = 'pending') AS pending,
				count(*) FILTER (WHERE status = 'embedded' AND embedding_model = $3) AS usable
			FROM experience_lines WHERE user_id = m.user_id
		) l
		WHERE m.job_posting_id = $1 AND m.user_id = $2`, postingID, userID, s.embeddingModel).
		Scan(&id, &m.Status, &m.Failure, &m.Score, &m.Model, &m.FinishedAt, &m.LinesMissed,
			&lines, &pending, &usable)
	if errors.Is(err, pgx.ErrNoRows) {
		return Match{}, ErrNotFound
	}
	if err != nil {
		return Match{}, err
	}
	switch {
	case m.Status == StatusReady:
		m.Requirements, err = s.requirements(ctx, id)
		return m, err
	case m.Status != StatusPending:
	case lines == 0:
		m.Waiting = ForExperience
	case pending > 0:
		m.Waiting = ForLines
	case usable == 0:
		m.Waiting = ForFailedLines
	default:
		m.Waiting = ForModel
	}
	return m, nil
}

// requirements reads a match's Requirements in the posting's order, each with
// its cited lines.
func (s *Store) requirements(ctx context.Context, matchID int64) ([]Requirement, error) {
	rows, err := s.db.Query(ctx, `
		SELECT r.position, r.text, r.must_have, r.verdict, r.reason,
			l.id, coalesce(l.section, ''), coalesce(l.text, ''), coalesce(d.id, 0), coalesce(d.title, '')
		FROM match_requirements r
		LEFT JOIN match_citations c ON c.requirement_id = r.id
		LEFT JOIN experience_lines l ON l.id = c.line_id
		LEFT JOIN documents d ON d.id = l.document_id
		WHERE r.match_id = $1
		ORDER BY r.position, c.position`, matchID)
	if err != nil {
		return nil, err
	}
	out := []Requirement{}
	last := -1
	var position int
	var r Requirement
	var lineID *int64
	var l CitedLine
	_, err = pgx.ForEachRow(rows, []any{&position, &r.Text, &r.MustHave, &r.Verdict, &r.Reason,
		&lineID, &l.Section, &l.Text, &l.DocumentID, &l.DocumentTitle}, func() error {
		if position != last {
			last = position
			out = append(out, r)
		}
		if lineID != nil {
			l.ID = *lineID
			current := &out[len(out)-1]
			current.Lines = append(current.Lines, l)
		}
		return nil
	})
	return out, err
}
