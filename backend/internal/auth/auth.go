// Package auth owns accounts and sessions: signup against an allowlist,
// argon2id password hashes, and server-side sessions stored hashed in Postgres.
//
// It knows nothing about HTTP. The server package turns these calls into
// routes and cookies.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	// SessionTTL is how long a session lives without being used. Each use
	// moves the expiry forward again (a sliding window).
	SessionTTL = 30 * 24 * time.Hour
	// renewEvery limits how often a busy session is written back: at most
	// once an hour, instead of on every request.
	renewEvery = time.Hour

	// PasswordMinLength matches the signup form (frontend/src/pages/auth/validation.ts).
	PasswordMinLength = 8
	// passwordMaxLength caps the work one request can ask argon2 to do.
	passwordMaxLength = 1024
	emailMaxLength    = 254
)

// Errors the server maps to responses. Each is safe to show: none says
// whether an account exists.
var (
	ErrInvalidEmail       = errors.New("auth: invalid email")
	ErrPasswordTooShort   = errors.New("auth: password too short")
	ErrPasswordTooLong    = errors.New("auth: password too long")
	ErrNotAllowed         = errors.New("auth: email not on the signup allowlist")
	ErrInvalidCredentials = errors.New("auth: wrong email or password")
	ErrSignupRefused      = errors.New("auth: cannot sign up with these details")
	ErrNoSession          = errors.New("auth: no valid session")
	ErrWrongPassword      = errors.New("auth: wrong current password")
)

// DB is the part of a pgx pool (or transaction) this package uses. An
// interface, not *pgxpool.Pool, so a caller can pass either.
type DB interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

// User is a signed-in account, as much of it as the app needs.
type User struct {
	ID    int64
	Email string
}

// Session is what the browser keeps: the secret token for its cookie, and
// when it runs out.
type Session struct {
	Token     string
	ExpiresAt time.Time
}

// Options configure a Service.
type Options struct {
	// SignupAllowlist holds the only emails that may sign up.
	SignupAllowlist []string
	// Now is the clock. Tests replace it to move time forward; nil means time.Now.
	Now func() time.Time
}

// Service signs people up, in and out.
type Service struct {
	db        DB
	allowlist map[string]bool
	now       func() time.Time
	// A real hash of a password nobody knows. Login checks it when the email
	// has no account, so that case takes as long as a wrong password.
	decoyHash string
}

// NewService builds a Service. It hashes one decoy password, so it takes a
// few milliseconds.
func NewService(db DB, opts Options) (*Service, error) {
	allow := make(map[string]bool, len(opts.SignupAllowlist))
	for _, email := range opts.SignupAllowlist {
		allow[NormalizeEmail(email)] = true
	}
	now := opts.Now
	if now == nil {
		now = time.Now
	}
	decoy, err := hashPassword(rand.Text())
	if err != nil {
		return nil, err
	}
	return &Service{db: db, allowlist: allow, now: now, decoyHash: decoy}, nil
}

// Signup creates an account and signs it in. An email that already has an
// account signs in when the password is right; otherwise it gets
// ErrSignupRefused, which never says the account exists.
func (s *Service) Signup(ctx context.Context, email, password string) (User, Session, error) {
	email = NormalizeEmail(email)
	if err := validateEmail(email); err != nil {
		return User{}, Session{}, err
	}
	if len(password) < PasswordMinLength {
		return User{}, Session{}, ErrPasswordTooShort
	}
	if len(password) > passwordMaxLength {
		return User{}, Session{}, ErrPasswordTooLong
	}
	// Checked before the database is touched, so the answer is the same
	// whether or not the email has an account.
	if !s.allowlist[email] {
		return User{}, Session{}, ErrNotAllowed
	}

	hash, err := hashPassword(password)
	if err != nil {
		return User{}, Session{}, err
	}
	user := User{Email: email}
	err = s.db.QueryRow(ctx, `
		INSERT INTO users (email, password_hash) VALUES ($1, $2)
		ON CONFLICT (email) DO NOTHING
		RETURNING id`, email, hash).Scan(&user.ID)
	if errors.Is(err, pgx.ErrNoRows) {
		// The email has an account already. Its owner, back again, is
		// signed in; anyone else learns nothing about it.
		user, session, err := s.Login(ctx, email, password)
		if errors.Is(err, ErrInvalidCredentials) {
			err = ErrSignupRefused
		}
		return user, session, err
	}
	if err != nil {
		return User{}, Session{}, err
	}

	session, err := s.startSession(ctx, user.ID)
	return user, session, err
}

// Login checks an email and password and starts a session. A wrong password
// and an unknown email both return ErrInvalidCredentials, after the same
// amount of hashing work.
func (s *Service) Login(ctx context.Context, email, password string) (User, Session, error) {
	email = NormalizeEmail(email)
	if len(password) > passwordMaxLength {
		return User{}, Session{}, ErrInvalidCredentials
	}

	user := User{Email: email}
	var hash string
	err := s.db.QueryRow(ctx,
		`SELECT id, password_hash FROM users WHERE email = $1`, email).Scan(&user.ID, &hash)
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		// No such account: do the same work anyway, then fail.
		_, _ = verifyPassword(password, s.decoyHash)
		return User{}, Session{}, ErrInvalidCredentials
	case err != nil:
		return User{}, Session{}, err
	}

	ok, err := verifyPassword(password, hash)
	if err != nil {
		return User{}, Session{}, err
	}
	if !ok {
		return User{}, Session{}, ErrInvalidCredentials
	}
	session, err := s.startSession(ctx, user.ID)
	return user, session, err
}

// Authenticate returns the user a session token belongs to. When the
// session is due for renewal it moves the expiry forward and returns the new
// one in renewed; otherwise renewed is the zero time.
func (s *Service) Authenticate(ctx context.Context, token string) (user User, renewed time.Time, err error) {
	if token == "" {
		return User{}, time.Time{}, ErrNoSession
	}
	now := s.now()
	hash := hashToken(token)
	var lastSeen time.Time
	err = s.db.QueryRow(ctx, `
		SELECT u.id, u.email, s.last_seen_at
		FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = $1 AND s.expires_at > $2`, hash, now).
		Scan(&user.ID, &user.Email, &lastSeen)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, time.Time{}, ErrNoSession
	}
	if err != nil {
		return User{}, time.Time{}, err
	}

	if now.Sub(lastSeen) >= renewEvery {
		renewed = now.Add(SessionTTL)
		if _, err := s.db.Exec(ctx,
			`UPDATE sessions SET last_seen_at = $2, expires_at = $3 WHERE token_hash = $1`,
			hash, now, renewed); err != nil {
			return User{}, time.Time{}, err
		}
	}
	return user, renewed, nil
}

// Logout ends the session with this token, if there is one.
func (s *Service) Logout(ctx context.Context, token string) error {
	if token == "" {
		return nil
	}
	_, err := s.db.Exec(ctx, `DELETE FROM sessions WHERE token_hash = $1`, hashToken(token))
	return err
}

// ChangePassword replaces a signed-in user’s password. It needs the current
// one, and signs out every session of the user except the one with keepToken,
// so a browser that was left logged in somewhere else loses access.
//
// The new hash and the session clean-up are one SQL statement, so either both
// happen or neither does.
func (s *Service) ChangePassword(ctx context.Context, userID int64, keepToken, current, next string) error {
	if len(next) < PasswordMinLength {
		return ErrPasswordTooShort
	}
	if len(next) > passwordMaxLength {
		return ErrPasswordTooLong
	}
	if err := s.checkPassword(ctx, userID, current); err != nil {
		return err
	}
	hash, err := hashPassword(next)
	if err != nil {
		return err
	}
	_, err = s.db.Exec(ctx, `
		WITH changed AS (
			UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id
		)
		DELETE FROM sessions
		WHERE user_id = $1 AND token_hash <> $3 AND EXISTS (SELECT 1 FROM changed)`,
		userID, hash, hashToken(keepToken))
	return err
}

// DeleteAccount removes a signed-in user after checking their password. Every
// table that holds user data points at users with ON DELETE CASCADE, so this
// one DELETE removes the user’s documents, lines and vectors, jobs,
// applications and sessions together, or none of them. A migration that adds
// a table of user data must do the same; TestDeletingAnAccountRemovesEverything
// fails when one does not.
func (s *Service) DeleteAccount(ctx context.Context, userID int64, password string) error {
	if err := s.checkPassword(ctx, userID, password); err != nil {
		return err
	}
	_, err := s.db.Exec(ctx, `DELETE FROM users WHERE id = $1`, userID)
	return err
}

// checkPassword is ErrWrongPassword unless password is the user’s own.
func (s *Service) checkPassword(ctx context.Context, userID int64, password string) error {
	if len(password) > passwordMaxLength {
		return ErrWrongPassword
	}
	var hash string
	err := s.db.QueryRow(ctx, `SELECT password_hash FROM users WHERE id = $1`, userID).Scan(&hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNoSession // deleted meanwhile
	}
	if err != nil {
		return err
	}
	ok, err := verifyPassword(password, hash)
	if err != nil {
		return err
	}
	if !ok {
		return ErrWrongPassword
	}
	return nil
}

// startSession stores a new session for the user and returns its token. Only
// the token's hash is stored.
func (s *Service) startSession(ctx context.Context, userID int64) (Session, error) {
	now := s.now()
	session := Session{
		// 26 characters of base32 from the system's secure random source:
		// about 130 bits, far too many to guess.
		Token:     rand.Text(),
		ExpiresAt: now.Add(SessionTTL),
	}
	if _, err := s.db.Exec(ctx, `
		INSERT INTO sessions (token_hash, user_id, created_at, last_seen_at, expires_at)
		VALUES ($1, $2, $3, $3, $4)`,
		hashToken(session.Token), userID, now, session.ExpiresAt); err != nil {
		return Session{}, err
	}
	// Tidy up this user's sessions that ran out.
	if _, err := s.db.Exec(ctx,
		`DELETE FROM sessions WHERE user_id = $1 AND expires_at <= $2`, userID, now); err != nil {
		return Session{}, err
	}
	return session, nil
}

// hashToken is SHA-256, not argon2: a session token is 130 random bits, so
// there is nothing to guess and a fast hash is enough. A password is short
// and human, which is why it needs a slow one.
func hashToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// NormalizeEmail is the form an email is stored and compared in: signup and
// login both use it, and so does anything that must treat two spellings of an
// address as one (the rate limits).
func NormalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// validateEmail makes the same check as the signup form: one @, something
// before it, and a dot inside what follows. Only an email that can receive
// mail proves more.
func validateEmail(email string) error {
	local, domain, ok := strings.Cut(email, "@")
	if !ok || local == "" || len(email) > emailMaxLength ||
		strings.ContainsAny(email, " \t\r\n") || strings.Contains(domain, "@") {
		return ErrInvalidEmail
	}
	dot := strings.LastIndex(domain, ".")
	if dot <= 0 || dot == len(domain)-1 {
		return ErrInvalidEmail
	}
	return nil
}
