package matching

import (
	"context"
	"crypto/rand"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

// The queue is the matches table: a pending match is waiting. It works as the
// embedding queue does (experience/queue.go): claim a match until a deadline,
// work it out holding no transaction, then store the outcome if the match is
// still this worker's.

// job is one claimed match, with what it is made from as it was at the claim.
type job struct {
	claim       string // the token that proves the match is still this worker's
	matchID     int64
	postingID   int64
	userID      int64
	postingText string
	experience  string // the hash of the user's line IDs, see experienceHash
	linesMissed int
}

// experienceHash is an SQL expression for the state of a user's Experience: a
// hash of the IDs of all their lines. A changed or new line has a new ID, an
// unchanged one keeps it, and embedding again changes none.
const experienceHash = `(
	SELECT md5(coalesce(string_agg(l.id::text, ',' ORDER BY l.id), ''))
	FROM experience_lines l WHERE l.user_id = m.user_id)`

// Wake tells a running Worker to look at the queue, without waiting for it.
// Call it when a match may have become ready to work out: one was queued, or
// the lines it waited for were embedded.
func (s *Store) Wake() {
	select {
	case s.queued <- struct{}{}:
	default: // a signal is already waiting
	}
}

// PostingAdded queues the match of a new posting, in the transaction that
// adds it. Call Wake after the commit.
func (s *Store) PostingAdded(ctx context.Context, tx pgx.Tx, userID, postingID int64) error {
	_, err := tx.Exec(ctx, `INSERT INTO matches (user_id, job_posting_id) VALUES ($1, $2)`, userID, postingID)
	return err
}

// PostingTextChanged reacts to a corrected text, in the transaction that
// changes it. Call Wake after the commit.
//
// A failed match has no result to keep, so it is tried again. One that is
// waiting will read the new text, and one being worked out notices when it
// ends (see finish). A ready one stays: it is redone only on request.
func (s *Store) PostingTextChanged(ctx context.Context, tx pgx.Tx, postingID int64) error {
	_, err := tx.Exec(ctx, `
		UPDATE matches SET status = 'pending', failure = NULL, queued_at = now()
		WHERE job_posting_id = $1 AND status = 'failed'`, postingID)
	return err
}

// Retry queues a failed match again and returns the match. A match that hasn't
// failed is left as it is.
func (s *Store) Retry(ctx context.Context, userID, postingID int64) (Match, error) {
	if _, err := s.db.Exec(ctx, `
		UPDATE matches SET status = 'pending', failure = NULL, queued_at = now()
		WHERE job_posting_id = $1 AND user_id = $2 AND status = 'failed'`, postingID, userID); err != nil {
		return Match{}, err
	}
	s.Wake()
	return s.Get(ctx, userID, postingID)
}

// claim takes the match that has waited longest, until the given time.
// ok is false when none can be worked out now.
//
// It passes over matches whose user has lines waiting to be embedded, so that
// none is based on half a resume, and those whose user has no line to search.
// Both become claimable by themselves when that changes. Lines that failed
// don't hold a match up: it goes ahead with the others and counts them.
func (s *Store) claim(ctx context.Context, now, until time.Time) (j job, ok bool, err error) {
	j.claim = rand.Text()
	err = s.db.QueryRow(ctx, `
		WITH picked AS MATERIALIZED (
			SELECT w.id FROM matches w
			WHERE w.status = 'pending' AND (w.claimed_until IS NULL OR w.claimed_until <= $1)
				AND NOT EXISTS (SELECT 1 FROM experience_lines
					WHERE user_id = w.user_id AND status = 'pending')
				AND EXISTS (SELECT 1 FROM experience_lines
					WHERE user_id = w.user_id AND status = 'embedded' AND embedding_model = $4)
			ORDER BY w.queued_at, w.id
			LIMIT 1
			FOR UPDATE SKIP LOCKED
		)
		UPDATE matches m SET claim = $2, claimed_until = $3
		FROM picked, job_postings p
		WHERE m.id = picked.id AND p.id = m.job_posting_id
		RETURNING m.id, p.id, m.user_id, p.text, `+experienceHash+`,
			(SELECT count(*) FROM experience_lines l
			 WHERE l.user_id = m.user_id AND l.embedding_model IS DISTINCT FROM $4)`,
		now, j.claim, until, s.embeddingModel).
		Scan(&j.matchID, &j.postingID, &j.userID, &j.postingText, &j.experience, &j.linesMissed)
	if errors.Is(err, pgx.ErrNoRows) {
		return job{}, false, nil
	}
	return j, err == nil, err
}

// storeResult ends a claim with the match ready.
func (s *Store) storeResult(ctx context.Context, j job, model string, reqs []judged, now time.Time) error {
	var points *int
	if n, ok := score(reqs); ok {
		points = &n
	}
	return s.finish(ctx, j, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `
			UPDATE matches m
			SET status = 'ready', claim = NULL, claimed_until = NULL, score = $2, model = $3,
				finished_at = $4, lines_missed = $5, experience_hash = $6,
				posting_hash = (SELECT md5(p.text) FROM job_postings p WHERE p.id = m.job_posting_id)
			WHERE m.id = $1`, j.matchID, points, model, now, j.linesMissed, j.experience); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM match_requirements WHERE match_id = $1`, j.matchID); err != nil {
			return err
		}
		for i, r := range reqs {
			var id int64
			if err := tx.QueryRow(ctx, `
				INSERT INTO match_requirements (match_id, position, text, must_have, verdict, reason)
				VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
				j.matchID, i, r.text, r.mustHave, r.verdict, r.reason).Scan(&id); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO match_citations (requirement_id, line_id, position)
				SELECT $1, line.id, line.position
				FROM unnest($2::bigint[]) WITH ORDINALITY AS line(id, position)`, id, r.lines); err != nil {
				return err
			}
		}
		return nil
	})
}

// storeFailure ends a claim with the match failed, for a reason the user reads.
func (s *Store) storeFailure(ctx context.Context, j job, reason string) error {
	return s.finish(ctx, j, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			UPDATE matches SET status = 'failed', failure = $2, claim = NULL, claimed_until = NULL
			WHERE id = $1`, j.matchID, reason)
		return err
	})
}

// release ends a claim with the match waiting again, for any worker to take.
func (s *Store) release(ctx context.Context, j job) error {
	_, err := s.db.Exec(ctx, `
		UPDATE matches SET claim = NULL, claimed_until = NULL
		WHERE id = $1 AND claim = $2`, j.matchID, j.claim)
	return err
}

// finish ends a claim by running store, unless the outcome no longer counts:
//
//   - the match is gone, or another worker took it after the claim ran out:
//     nothing happens;
//   - the posting's text or the user's Experience changed since the claim: the
//     match waits again, to be worked out from what they say now.
//
// It locks in the order everything else does, so that nothing can change
// between this check and the commit, and nothing deadlocks: the user, their
// documents (as experience's settle does), the posting, then the match.
func (s *Store) finish(ctx context.Context, j job, store func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM users WHERE id = $1 FOR KEY SHARE`, j.userID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			SELECT 1 FROM documents WHERE user_id = $1 ORDER BY id FOR SHARE`, j.userID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT 1 FROM job_postings WHERE id = $1 FOR SHARE`, j.postingID); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			SELECT id FROM matches WHERE id = $1 AND claim = $2 FOR UPDATE`, j.matchID, j.claim).
			Scan(new(int64)); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			return err
		}
		var unchanged bool
		if err := tx.QueryRow(ctx, `
			SELECT p.text = $2 AND `+experienceHash+` = $3
			FROM matches m JOIN job_postings p ON p.id = m.job_posting_id
			WHERE m.id = $1`, j.matchID, j.postingText, j.experience).Scan(&unchanged); err != nil {
			return err
		}
		if !unchanged {
			_, err := tx.Exec(ctx, `UPDATE matches SET claim = NULL, claimed_until = NULL WHERE id = $1`, j.matchID)
			return err
		}
		return store(tx)
	})
}
