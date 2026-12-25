package experience

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// Requeued is what RequeueOtherModels did.
type Requeued struct {
	// Lines went back to waiting: they were embedded by another model.
	Lines int
	// Failed lines were left as they are. They have no vector and so no
	// model; their owner presses "Process again" when ready.
	Failed int
}

// RequeueOtherModels puts every embedded line whose vector was made by a model
// other than model back in the embedding queue, and drops that vector, which
// search could no longer use. It touches nothing else, so running it again
// finds nothing to do.
//
// It works one document at a time, each in its own short transaction, and
// takes the locks in the order settle (queue.go) describes: the user, then
// the document, then its lines. So a worker storing vectors, or a user
// replacing, retrying or deleting a document, waits at most for one
// document's update, and can't deadlock with it. A document replaced or
// deleted after it was found is simply skipped or seen as it now is, because
// each update checks the lines again under the lock.
//
// It doesn't wake a Worker: the Store of another process can't be reached
// from here. A running API picks the lines up on its next poll.
func (s *Store) RequeueOtherModels(ctx context.Context, model string) (Requeued, error) {
	type docOfUser struct{ user, doc int64 }
	rows, err := s.db.Query(ctx, `
		SELECT DISTINCT user_id, document_id FROM experience_lines
		WHERE status = 'embedded' AND embedding_model <> $1
		ORDER BY document_id`, model)
	if err != nil {
		return Requeued{}, err
	}
	docs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (docOfUser, error) {
		var d docOfUser
		err := r.Scan(&d.user, &d.doc)
		return d, err
	})
	if err != nil {
		return Requeued{}, err
	}

	var out Requeued
	for _, d := range docs {
		var n int
		err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `SELECT 1 FROM users WHERE id = $1 FOR KEY SHARE`, d.user); err != nil {
				return err
			}
			// The same lock Retry takes. A document deleted since it was
			// found has no row, and then no lines to change either.
			if _, err := tx.Exec(ctx, `SELECT 1 FROM documents WHERE id = $1 FOR NO KEY UPDATE`, d.doc); err != nil {
				return err
			}
			tag, err := tx.Exec(ctx, `
				UPDATE experience_lines
				SET status = 'pending', embedding = NULL, embedding_model = NULL
				WHERE document_id = $1 AND status = 'embedded' AND embedding_model <> $2`, d.doc, model)
			n = int(tag.RowsAffected())
			return err
		})
		if err != nil {
			return out, err
		}
		out.Lines += n
	}

	err = s.db.QueryRow(ctx, `SELECT count(*) FROM experience_lines WHERE status = 'failed'`).Scan(&out.Failed)
	return out, err
}
