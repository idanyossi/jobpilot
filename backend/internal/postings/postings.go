// Package postings owns Job postings: the advertisements a user pastes and
// saves, with the company, title, an optional link and the text.
//
// It knows nothing about HTTP. Every call takes the signed-in user's ID and
// touches only that user's rows, so someone else's posting is "not found".
// A posting's text is untrusted: the package stores it as given (line breaks
// kept) and never interprets it. A link is only stored and shown, never
// fetched.
package postings

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	// MaxTextBytes caps a posting's text: 100 KB, far more than any advertisement.
	MaxTextBytes = 100_000
	// MaxNameRunes caps the company and the title, in characters.
	MaxNameRunes = 200
	// MaxURLBytes caps a link.
	MaxURLBytes = 2000
)

// Errors the server maps to responses. Each says what to fix.
var (
	ErrCompanyMissing = errors.New("postings: company missing")
	ErrCompanyTooLong = errors.New("postings: company too long")
	ErrTitleMissing   = errors.New("postings: title missing")
	ErrTitleTooLong   = errors.New("postings: title too long")
	ErrURLInvalid     = errors.New("postings: link must be an http or https address")
	ErrURLTooLong     = errors.New("postings: link too long")
	ErrTextMissing    = errors.New("postings: text missing")
	ErrTextTooLarge   = errors.New("postings: text too large")
	ErrNotText        = errors.New("postings: not plain text")
	ErrNotFound       = errors.New("postings: no such job posting for this user")
)

// Draft is what the user sends to add or correct a posting.
type Draft struct {
	Company string
	Title   string
	URL     string // optional
	Text    string
}

// Summary describes a posting without its text, for the list.
type Summary struct {
	ID        int64
	Company   string
	Title     string
	URL       string // empty when there is none
	CreatedAt time.Time
	UpdatedAt time.Time
}

// Posting is one Job posting with its text.
type Posting struct {
	Summary
	Text string
}

// DB is the part of a pgx pool this package uses.
type DB interface {
	Begin(ctx context.Context) (pgx.Tx, error)
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// Matches keeps each posting's Match (matching.Store). The first two run in the
// transaction that changes the posting, so a posting never lacks its match.
type Matches interface {
	PostingAdded(ctx context.Context, tx pgx.Tx, userID, postingID int64) error
	PostingTextChanged(ctx context.Context, tx pgx.Tx, postingID int64) error
	// Wake says, after the commit, that there may be a match to work out.
	Wake()
}

// Store reads and writes Job postings.
type Store struct {
	db      DB
	matches Matches
}

// NewStore builds a Store on a pool.
func NewStore(db DB, matches Matches) *Store { return &Store{db: db, matches: matches} }

// squash collapses every run of whitespace to one space.
func squash(s string) string { return strings.Join(strings.Fields(s), " ") }

// Clean checks a draft and returns it tidied: names squashed to one line,
// the link trimmed, the text with `\n` line breaks and no blank edges.
func (d Draft) Clean() (Draft, error) {
	d.Company, d.Title = squash(d.Company), squash(d.Title)
	d.URL = strings.TrimSpace(d.URL)
	switch {
	case d.Company == "":
		return d, ErrCompanyMissing
	case utf8.RuneCountInString(d.Company) > MaxNameRunes:
		return d, ErrCompanyTooLong
	case d.Title == "":
		return d, ErrTitleMissing
	case utf8.RuneCountInString(d.Title) > MaxNameRunes:
		return d, ErrTitleTooLong
	case len(d.URL) > MaxURLBytes:
		return d, ErrURLTooLong
	case d.URL != "" && !IsWebAddress(d.URL):
		return d, ErrURLInvalid
	case len(d.Text) > MaxTextBytes:
		return d, ErrTextTooLarge
	case !isPlainText(d.Text):
		return d, ErrNotText
	}
	d.Text = strings.TrimSpace(strings.ReplaceAll(strings.ReplaceAll(d.Text, "\r\n", "\n"), "\r", "\n"))
	if d.Text == "" {
		return d, ErrTextMissing
	}
	return d, nil
}

// IsWebAddress reports whether s is an absolute http or https address with a
// host, and nothing else: no other scheme (javascript:, data:, file:), no
// spaces or control characters, and no user name or password in it.
func IsWebAddress(s string) bool {
	for _, r := range s {
		if r <= 0x20 || r == 0x7f {
			return false
		}
	}
	u, err := url.Parse(s)
	if err != nil || u.Host == "" || u.Hostname() == "" || u.User != nil {
		return false
	}
	return strings.EqualFold(u.Scheme, "http") || strings.EqualFold(u.Scheme, "https")
}

// isPlainText refuses what pasted text can't contain: invalid UTF-8 and
// control characters other than tab and line breaks.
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

const summaryColumns = `id, company, title, COALESCE(url, ''), created_at, updated_at`

func scan(row pgx.Row, p *Posting) error {
	return row.Scan(&p.ID, &p.Company, &p.Title, &p.URL, &p.CreatedAt, &p.UpdatedAt, &p.Text)
}

// Create stores a new posting for the user and queues its Match.
func (s *Store) Create(ctx context.Context, userID int64, draft Draft) (Posting, error) {
	d, err := draft.Clean()
	if err != nil {
		return Posting{}, err
	}
	var p Posting
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := scan(tx.QueryRow(ctx, `
			INSERT INTO job_postings (user_id, company, title, url, text)
			VALUES ($1, $2, $3, NULLIF($4, ''), $5)
			RETURNING `+summaryColumns+`, text`, userID, d.Company, d.Title, d.URL, d.Text), &p); err != nil {
			return err
		}
		return s.matches.PostingAdded(ctx, tx, userID, p.ID)
	})
	if err != nil {
		return Posting{}, err
	}
	s.matches.Wake()
	return p, nil
}

// Update corrects a posting the user owns. It keeps the id and created_at.
// Its Match only reads the text, so it hears only of a changed text.
func (s *Store) Update(ctx context.Context, userID, id int64, draft Draft) (Posting, error) {
	d, err := draft.Clean()
	if err != nil {
		return Posting{}, err
	}
	var p Posting
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var before string
		if err := tx.QueryRow(ctx, `
			SELECT text FROM job_postings WHERE id = $1 AND user_id = $2 FOR NO KEY UPDATE`,
			id, userID).Scan(&before); err != nil {
			return err
		}
		if err := scan(tx.QueryRow(ctx, `
			UPDATE job_postings
			SET company = $3, title = $4, url = NULLIF($5, ''), text = $6, updated_at = now()
			WHERE id = $1 AND user_id = $2
			RETURNING `+summaryColumns+`, text`, id, userID, d.Company, d.Title, d.URL, d.Text), &p); err != nil {
			return err
		}
		if p.Text == before {
			return nil
		}
		return s.matches.PostingTextChanged(ctx, tx, id)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return Posting{}, ErrNotFound
	}
	if err != nil {
		return Posting{}, err
	}
	s.matches.Wake()
	return p, nil
}

// List returns the user's postings, newest first, without their text.
func (s *Store) List(ctx context.Context, userID int64) ([]Summary, error) {
	rows, err := s.db.Query(ctx, `
		SELECT `+summaryColumns+` FROM job_postings
		WHERE user_id = $1 ORDER BY created_at DESC, id DESC`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Summary{}
	for rows.Next() {
		var s Summary
		if err := rows.Scan(&s.ID, &s.Company, &s.Title, &s.URL, &s.CreatedAt, &s.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// Get returns one of the user's postings with its text.
func (s *Store) Get(ctx context.Context, userID, id int64) (Posting, error) {
	var p Posting
	err := scan(s.db.QueryRow(ctx, `
		SELECT `+summaryColumns+`, text FROM job_postings WHERE id = $1 AND user_id = $2`,
		id, userID), &p)
	if errors.Is(err, pgx.ErrNoRows) {
		return Posting{}, ErrNotFound
	}
	return p, err
}

// Delete removes one of the user's postings. What hangs off it (an
// Application, its Match) goes with it, by ON DELETE CASCADE.
func (s *Store) Delete(ctx context.Context, userID, id int64) error {
	tag, err := s.db.Exec(ctx, `DELETE FROM job_postings WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}
