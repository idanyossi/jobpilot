// Package aikey keeps a user's own AI key: sealed at rest, shown only as a
// provider and a hint, and checked once with the provider before it is saved.
//
// The key is the most sensitive thing JobPilot holds, so this package never
// puts it into an error, and callers must not log it either.
package aikey

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/idanyossi/jobpilot/backend/internal/secrets"
)

// Provider names an AI provider.
type Provider string

// OpenAI is the only provider so far.
const OpenAI Provider = "openai"

// Errors callers tell apart. None of them carries the key.
var (
	// ErrRejected means the provider refused the key: only this means the key is wrong.
	ErrRejected = errors.New("aikey: the provider refused the key")
	// ErrUnavailable means the provider could not be reached, timed out or is
	// rate-limiting, so nothing is known about the key.
	ErrUnavailable = errors.New("aikey: the provider could not check the key")
	// ErrBadFormat means the text cannot be a key.
	ErrBadFormat = errors.New("aikey: the key has an impossible shape")
	// ErrUnknownProvider means the provider is not supported.
	ErrUnknownProvider = errors.New("aikey: unknown provider")
	// ErrNoKey means the user has not saved a key.
	ErrNoKey = errors.New("aikey: no key saved")
	// ErrUnreadable means a key is saved but can't be decrypted, such as after
	// JOBPILOT_MASTER_KEY changed: only a new key helps.
	ErrUnreadable = errors.New("aikey: the saved key can't be decrypted")
)

// Verifier makes one test call to a provider that costs nothing. Tests fake it.
// Implementations return ErrRejected or ErrUnavailable and must not put the
// key into any error.
type Verifier interface {
	Verify(ctx context.Context, provider Provider, key string) error
}

// Status is all anyone but the key's owner's own code may know about a key.
type Status struct {
	Provider Provider
	Hint     string
}

// Store reads and writes users' keys.
type Store struct {
	pool     *pgxpool.Pool
	box      *secrets.Box
	verifier Verifier
}

// NewStore returns a Store.
func NewStore(pool *pgxpool.Pool, box *secrets.Box, v Verifier) *Store {
	return &Store{pool: pool, box: box, verifier: v}
}

const (
	minKeyLen = 16
	maxKeyLen = 256
)

// Clean trims the text and checks it can be a key: one run of visible ASCII.
func Clean(key string) (string, error) {
	key = strings.TrimSpace(key)
	if len(key) < minKeyLen || len(key) > maxKeyLen {
		return "", ErrBadFormat
	}
	for _, r := range key {
		if r > unicode.MaxASCII || !unicode.IsPrint(r) || r == ' ' {
			return "", ErrBadFormat
		}
	}
	return key, nil
}

func additionalData(userID int64) []byte {
	return []byte("user:" + strconv.FormatInt(userID, 10))
}

// Save checks the key with the provider and, only if it is accepted, seals and
// stores it in place of any key the user had. On any failure the old key stays.
func (s *Store) Save(ctx context.Context, userID int64, provider Provider, key string) (Status, error) {
	if provider != OpenAI {
		return Status{}, ErrUnknownProvider
	}
	key, err := Clean(key)
	if err != nil {
		return Status{}, err
	}
	if err := s.verifier.Verify(ctx, provider, key); err != nil {
		if errors.Is(err, ErrRejected) {
			return Status{}, ErrRejected
		}
		// Whatever else went wrong says nothing about the key; the original
		// error is dropped on purpose, as it may quote the request.
		return Status{}, ErrUnavailable
	}
	sealed, err := s.box.Seal([]byte(key), additionalData(userID))
	if err != nil {
		return Status{}, errors.New("aikey: sealing failed")
	}
	st := Status{Provider: provider, Hint: secrets.Hint(key)}
	tag, err := s.pool.Exec(ctx, `
		UPDATE users SET llm_api_key_enc = $2, llm_api_key_hint = $3, llm_provider = $4
		WHERE id = $1`, userID, sealed, st.Hint, string(st.Provider))
	if err != nil {
		return Status{}, fmt.Errorf("aikey: store: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Status{}, errors.New("aikey: no such user")
	}
	return st, nil
}

// Get returns the provider and hint of the user's key, or ErrNoKey.
func (s *Store) Get(ctx context.Context, userID int64) (Status, error) {
	var hint, provider *string
	err := s.pool.QueryRow(ctx,
		`SELECT llm_api_key_hint, llm_provider FROM users WHERE id = $1`, userID).Scan(&hint, &provider)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (hint == nil || provider == nil)) {
		return Status{}, ErrNoKey
	}
	if err != nil {
		return Status{}, fmt.Errorf("aikey: read: %w", err)
	}
	return Status{Provider: Provider(*provider), Hint: *hint}, nil
}

// Remove deletes the user's key. It is not an error to have none.
func (s *Store) Remove(ctx context.Context, userID int64) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE users SET llm_api_key_enc = NULL, llm_api_key_hint = NULL, llm_provider = NULL
		WHERE id = $1`, userID)
	if err != nil {
		return fmt.Errorf("aikey: remove: %w", err)
	}
	return nil
}

// Key returns the user's decrypted key and its provider, for server code that
// calls the provider for them (such as embedding their Experience lines). It is
// not exposed over HTTP. The caller must not log, store or return the key.
//
// It returns ErrNoKey or ErrUnreadable when the user has to save a key; any
// other error says nothing about the key.
func (s *Store) Key(ctx context.Context, userID int64) (string, Provider, error) {
	var sealed []byte
	var provider *string
	err := s.pool.QueryRow(ctx,
		`SELECT llm_api_key_enc, llm_provider FROM users WHERE id = $1`, userID).Scan(&sealed, &provider)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (sealed == nil || provider == nil)) {
		return "", "", ErrNoKey
	}
	if err != nil {
		return "", "", fmt.Errorf("aikey: read: %w", err)
	}
	plain, err := s.box.Open(sealed, additionalData(userID))
	if err != nil {
		return "", "", ErrUnreadable
	}
	return string(plain), Provider(*provider), nil
}
