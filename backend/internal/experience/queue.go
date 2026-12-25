package experience

import (
	"context"
	"crypto/rand"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

// The embedding queue is the experience_lines table itself: a pending line
// is waiting to be embedded. A worker takes lines in three short steps:
//
//  1. claim: mark up to a batch of lines as its own, until a deadline;
//  2. embed them, holding no transaction and no lock, however long it takes;
//  3. store the vectors (or the failure), if the lines are still its own.
//
// Holding row locks during step 2 instead would free a crashed worker's lines
// at once, but the user couldn't replace or delete a document until the
// model had answered.

// batch is a set of lines one worker has claimed. They all belong to one
// user, because a hosted model is called with that user's own API key.
type batch struct {
	claim  string // the token that proves the lines are still this worker's
	userID int64
	ids    []int64
	docIDs []int64  // each line's document, in the order of ids
	texts  []string // what to embed, in the order of ids
}

// line is the batch with only its i-th line, under the same claim.
func (b batch) line(i int) batch { return b.slice(i, i+1) }

// from is the batch without its first i lines, under the same claim.
func (b batch) from(i int) batch { return b.slice(i, len(b.ids)) }

func (b batch) slice(i, j int) batch {
	b.ids, b.docIDs, b.texts = b.ids[i:j], b.docIDs[i:j], b.texts[i:j]
	return b
}

// wake tells a running Worker that lines were queued, without waiting for it.
func (s *Store) wake() {
	select {
	case s.queued <- struct{}{}:
	default: // a signal is already waiting
	}
}

// claim takes the oldest waiting lines of one user, up to limit, until the
// given time. An empty batch means nothing is waiting.
//
// FOR UPDATE locks the rows it picks, and SKIP LOCKED passes over rows another
// worker is picking at this moment, so two workers claiming at once get
// different lines and neither waits for the other. Once the statement ends,
// claimed_until keeps the lines taken. MATERIALIZED makes Postgres pick the
// rows exactly once.
func (s *Store) claim(ctx context.Context, now, until time.Time, limit int) (batch, error) {
	b := batch{claim: rand.Text()}
	rows, err := s.db.Query(ctx, `
		WITH oldest AS MATERIALIZED (
			SELECT user_id FROM experience_lines
			WHERE status = 'pending' AND (claimed_until IS NULL OR claimed_until <= $1)
			ORDER BY id
			LIMIT 1
			FOR UPDATE SKIP LOCKED
		), picked AS MATERIALIZED (
			SELECT id FROM experience_lines
			WHERE status = 'pending' AND (claimed_until IS NULL OR claimed_until <= $1)
				AND user_id = (SELECT user_id FROM oldest)
			ORDER BY id
			LIMIT $4
			FOR UPDATE SKIP LOCKED
		)
		UPDATE experience_lines l SET claim = $2, claimed_until = $3
		FROM picked WHERE l.id = picked.id
		RETURNING l.id, l.document_id, l.user_id, l.section, l.text`, now, b.claim, until, limit)
	if err != nil {
		return batch{}, err
	}
	var id, docID int64
	var section, text string
	_, err = pgx.ForEachRow(rows, []any{&id, &docID, &b.userID, &section, &text}, func() error {
		b.ids = append(b.ids, id)
		b.docIDs = append(b.docIDs, docID)
		b.texts = append(b.texts, textToEmbed(section, text))
		return nil
	})
	return b, err
}

// textToEmbed is a line with the heading it sits under, so its vector also
// says where the work was done, not only what was done.
func textToEmbed(section, text string) string {
	if section == "" {
		return text
	}
	return section + "\n" + text
}

// storeVectors ends a claim with the lines embedded: vectors[i] is ids[i]'s.
func (s *Store) storeVectors(ctx context.Context, b batch, model string, vectors [][]float32) error {
	literals := make([]string, len(vectors))
	for i, v := range vectors {
		literals[i] = rag.VectorLiteral(v)
	}
	return s.settle(ctx, b, `
		UPDATE experience_lines l
		SET status = 'embedded', embedding = made.vector::vector, embedding_model = $3,
			claim = NULL, claimed_until = NULL
		FROM unnest($1::bigint[], $4::text[]) AS made(id, vector)
		WHERE l.id = made.id AND l.claim = $2`, model, literals)
}

// storeFailure ends a claim with the lines failed, for a reason the user reads.
func (s *Store) storeFailure(ctx context.Context, b batch, reason string) error {
	return s.settle(ctx, b, `
		UPDATE experience_lines
		SET status = 'failed', failure = $3, claim = NULL, claimed_until = NULL
		WHERE id = ANY($1::bigint[]) AND claim = $2`, reason)
}

// release ends a claim with the lines waiting again, for any worker to take.
func (s *Store) release(ctx context.Context, b batch) error {
	return s.settle(ctx, b, `
		UPDATE experience_lines SET claim = NULL, claimed_until = NULL
		WHERE id = ANY($1::bigint[]) AND claim = $2`)
}

// settle ends a claim by running update, whose $1 is the batch's line IDs and
// $2 its claim. It changes only lines that are still this worker's: one may
// have been deleted meanwhile, or taken by another worker after the claim
// ran out.
//
// It locks the lines' user and documents before the lines, the order in which
// replacing and deleting lock them too. So one of the two waits for the other
// at the start, and they can't deadlock halfway. It must wait, not SKIP
// LOCKED: another worker's claim query can hold these rows for a moment while
// it finds out that they are taken, and a skipped line would stay claimed.
func (s *Store) settle(ctx context.Context, b batch, update string, args ...any) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM users WHERE id = $1 FOR KEY SHARE`, b.userID); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			SELECT 1 FROM documents WHERE id = ANY($1::bigint[]) ORDER BY id FOR SHARE`, b.docIDs); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, update, append([]any{b.ids, b.claim}, args...)...)
		return err
	})
}
