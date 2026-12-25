// Package experience owns Experience documents (a user's resumes and project
// write-ups) and the Experience lines they are split into: the citable units
// that Match reasons and Tailored bullets will point at.
//
// It knows nothing about HTTP. Every call takes the signed-in user's ID and
// touches only that user's rows, so one user can never read or change
// another's Experience: someone else's document is simply "not found".
package experience

import (
	"context"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Kinds of Experience document. The documents table also allows
// "job_posting", which milestone 2 uses; this package never reads or writes it.
const (
	KindResume  = "resume"
	KindProject = "project"
)

const (
	// MaxTextBytes caps one document's text: 100 KB, ten times a long
	// resume, so a stray file can't fill the database.
	MaxTextBytes = 100_000
	// MaxTitleRunes caps a title, in characters.
	MaxTitleRunes = 200
)

// Errors the server maps to responses. Each says what to fix.
var (
	ErrTitleMissing = errors.New("experience: title missing")
	ErrTitleTooLong = errors.New("experience: title too long")
	ErrKindInvalid  = errors.New("experience: kind must be resume or project")
	ErrTextMissing  = errors.New("experience: text missing")
	ErrTextTooLarge = errors.New("experience: text too large")
	ErrNotText      = errors.New("experience: not plain text")
	ErrNoLines      = errors.New("experience: no lines in the text")
	ErrNotFound     = errors.New("experience: no such document for this user")
)

// Line statuses. A pending line is in the embedding queue (queue.go); a Worker
// moves it to embedded or failed, and Retry moves a failed one back.
const (
	StatusPending  = "pending"
	StatusEmbedded = "embedded"
	StatusFailed   = "failed"
)

// Draft is what the user sends to add or replace a document.
type Draft struct {
	Title string
	Kind  string
	Text  string
}

// Summary describes a document without its text, for the list.
type Summary struct {
	ID        int64
	Title     string
	Kind      string
	CreatedAt time.Time
	UpdatedAt time.Time
	// How many of its lines are in each status.
	Pending, Embedded, Failed int
}

// Lines is the document's line count.
func (s Summary) Lines() int { return s.Pending + s.Embedded + s.Failed }

// Document is one Experience document, with its text and its lines in order.
type Document struct {
	Summary
	Text  string
	Lines []StoredLine
}

// StoredLine is an Experience line as stored. Its ID stays the same for as
// long as the line exists, so a Match reason can cite it.
type StoredLine struct {
	ID       int64
	Position int // its place in the document, from 0
	Section  string
	Text     string
	Status   string
	// Why embedding failed, as a sentence for the user, when Status is failed.
	Failure string
	// The model that made the line's vector, when Status is embedded.
	Model string
}

// DB is the part of a pgx pool this package uses. Begin runs a document and
// its lines in one transaction.
type DB interface {
	Begin(ctx context.Context) (pgx.Tx, error)
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Store reads and writes Experience documents.
type Store struct {
	db DB
	// queued holds one signal when lines were queued since a Worker last
	// looked. A second signal adds nothing, so it is dropped (see wake).
	queued chan struct{}
}

// NewStore builds a Store on a pool.
func NewStore(db DB) *Store { return &Store{db: db, queued: make(chan struct{}, 1)} }

// clean checks a draft and returns it tidied (title trimmed) with its lines.
func (d Draft) clean() (Draft, []Line, error) {
	d.Title = strings.Join(strings.Fields(d.Title), " ")
	switch {
	case d.Title == "":
		return d, nil, ErrTitleMissing
	case utf8.RuneCountInString(d.Title) > MaxTitleRunes:
		return d, nil, ErrTitleTooLong
	case d.Kind != KindResume && d.Kind != KindProject:
		return d, nil, ErrKindInvalid
	case len(d.Text) > MaxTextBytes:
		return d, nil, ErrTextTooLarge
	case !isPlainText(d.Text):
		return d, nil, ErrNotText
	case strings.TrimSpace(d.Text) == "":
		return d, nil, ErrTextMissing
	}
	lines := SplitLines(d.Text)
	if len(lines) == 0 {
		return d, nil, ErrNoLines
	}
	return d, lines, nil
}

// isPlainText refuses what a text file can't contain: invalid UTF-8 and
// control characters other than tab and line breaks. A PDF or a Word file
// renamed to .txt fails here.
func isPlainText(s string) bool {
	if !utf8.ValidString(s) {
		return false
	}
	for _, r := range s {
		if r < 0x20 && r != '\t' && r != '\n' && r != '\r' || r == 0x7f {
			return false
		}
	}
	return true
}

// Create stores a new document for the user and its lines, all waiting to
// be processed.
func (s *Store) Create(ctx context.Context, userID int64, draft Draft) (Document, error) {
	d, lines, err := draft.clean()
	if err != nil {
		return Document{}, err
	}
	var id int64
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			INSERT INTO documents (user_id, kind, title, body)
			VALUES ($1, $2, $3, $4)
			RETURNING id`, userID, d.Kind, d.Title, d.Text).Scan(&id); err != nil {
			return err
		}
		return insertLines(ctx, tx, userID, id, lines)
	})
	if err != nil {
		return Document{}, err
	}
	s.wake()
	return s.Get(ctx, userID, id)
}

// Replace swaps a document's title, kind and text for new ones. Its old lines
// are deleted and the new text's lines take their place, waiting to be
// processed. The document keeps its ID and the date it was added.
func (s *Store) Replace(ctx context.Context, userID, id int64, draft Draft) (Document, error) {
	d, lines, err := draft.clean()
	if err != nil {
		return Document{}, err
	}
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			UPDATE documents SET kind = $3, title = $4, body = $5, updated_at = now()
			WHERE id = $1 AND user_id = $2 AND kind IN ('resume', 'project')`,
			id, userID, d.Kind, d.Title, d.Text)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrNotFound
		}
		if _, err := tx.Exec(ctx, `DELETE FROM experience_lines WHERE document_id = $1`, id); err != nil {
			return err
		}
		return insertLines(ctx, tx, userID, id, lines)
	})
	if err != nil {
		return Document{}, err
	}
	s.wake()
	return s.Get(ctx, userID, id)
}

// insertLines stores lines in one statement: unnest turns the three arrays
// into rows, one per line, so 40 lines are one round trip, not 40.
func insertLines(ctx context.Context, tx pgx.Tx, userID, docID int64, lines []Line) error {
	positions := make([]int32, len(lines))
	sections := make([]string, len(lines))
	texts := make([]string, len(lines))
	for i, l := range lines {
		positions[i] = int32(i) // #nosec G115 -- at most MaxTextBytes lines
		sections[i] = l.Section
		texts[i] = l.Text
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO experience_lines (document_id, user_id, position, section, text)
		SELECT $1, $2, line.position, line.section, line.text
		FROM unnest($3::int[], $4::text[], $5::text[]) AS line(position, section, text)`,
		docID, userID, positions, sections, texts)
	return err
}

// The columns of a Summary, with each status counted. Postgres's FILTER
// counts only the rows that match its condition.
const summaryColumns = `
	d.id, d.title, d.kind, d.created_at, d.updated_at,
	count(l.id) FILTER (WHERE l.status = 'pending'),
	count(l.id) FILTER (WHERE l.status = 'embedded'),
	count(l.id) FILTER (WHERE l.status = 'failed')`

func scanSummary(row pgx.Row, s *Summary, extra ...any) error {
	return row.Scan(append([]any{&s.ID, &s.Title, &s.Kind, &s.CreatedAt, &s.UpdatedAt,
		&s.Pending, &s.Embedded, &s.Failed}, extra...)...)
}

// List returns the user's documents, newest first.
func (s *Store) List(ctx context.Context, userID int64) ([]Summary, error) {
	rows, err := s.db.Query(ctx, `
		SELECT `+summaryColumns+`
		FROM documents d LEFT JOIN experience_lines l ON l.document_id = d.id
		WHERE d.user_id = $1 AND d.kind IN ('resume', 'project')
		GROUP BY d.id
		ORDER BY d.created_at DESC, d.id DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	docs := []Summary{}
	for rows.Next() {
		var sum Summary
		if err := scanSummary(rows, &sum); err != nil {
			return nil, err
		}
		docs = append(docs, sum)
	}
	return docs, rows.Err()
}

// Get returns one of the user's documents with its lines in order, or
// ErrNotFound when the user has no document with that ID.
func (s *Store) Get(ctx context.Context, userID, id int64) (Document, error) {
	var doc Document
	err := scanSummary(s.db.QueryRow(ctx, `
		SELECT `+summaryColumns+`, d.body
		FROM documents d LEFT JOIN experience_lines l ON l.document_id = d.id
		WHERE d.id = $1 AND d.user_id = $2 AND d.kind IN ('resume', 'project')
		GROUP BY d.id`, id, userID), &doc.Summary, &doc.Text)
	if errors.Is(err, pgx.ErrNoRows) {
		return Document{}, ErrNotFound
	}
	if err != nil {
		return Document{}, err
	}

	rows, err := s.db.Query(ctx, `
		SELECT id, position, section, text, status,
			coalesce(failure, ''), coalesce(embedding_model, '')
		FROM experience_lines WHERE document_id = $1 ORDER BY position`, id)
	if err != nil {
		return Document{}, err
	}
	doc.Lines, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (StoredLine, error) {
		var l StoredLine
		err := row.Scan(&l.ID, &l.Position, &l.Section, &l.Text, &l.Status, &l.Failure, &l.Model)
		return l, err
	})
	return doc, err
}

// Retry puts a document's failed lines back in the embedding queue and
// returns the document. With no failed lines it changes nothing.
func (s *Store) Retry(ctx context.Context, userID, id int64) (Document, error) {
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		// Locking the document first, as Replace and Delete do, makes the
		// three take turns instead of deadlocking over its lines.
		var found int
		err := tx.QueryRow(ctx, `
			SELECT 1 FROM documents
			WHERE id = $1 AND user_id = $2 AND kind IN ('resume', 'project')
			FOR NO KEY UPDATE`, id, userID).Scan(&found)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			UPDATE experience_lines SET status = 'pending', failure = NULL
			WHERE document_id = $1 AND status = 'failed'`, id)
		return err
	})
	if err != nil {
		return Document{}, err
	}
	s.wake()
	return s.Get(ctx, userID, id)
}

// Delete removes one of the user's documents. Its lines, and their vectors,
// go with it (ON DELETE CASCADE).
func (s *Store) Delete(ctx context.Context, userID, id int64) error {
	tag, err := s.db.Exec(ctx, `
		DELETE FROM documents WHERE id = $1 AND user_id = $2 AND kind IN ('resume', 'project')`,
		id, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
