package server

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/auth"
	"github.com/idanyossi/jobpilot/backend/internal/ratelimit"
)

// The session cookie's name. The __Host- prefix makes the browser refuse
// the cookie unless it is Secure, has Path=/ and no Domain, so a subdomain
// can never plant or overwrite it. Plain-http development can't send Secure
// cookies, so it uses a plain name.
const (
	sessionCookieSecure   = "__Host-jobpilot_session"
	sessionCookieInsecure = "jobpilot_session"
)

// Messages the frontend shows as they are. One message for a wrong email
// and a wrong password, so nobody can find out which emails have accounts.
const (
	msgInvalidCredentials = "That email and password don’t match an account. Check both and try again."
	msgNotAllowed         = "Accounts aren’t open yet. For now, only invited emails can sign up."
	msgSignupRefused      = "We couldn’t sign you up with these details. If you already have an account, log in."
	msgInvalidEmail       = "Enter an email address like name@example.com."
	msgPasswordTooShort   = "Use at least 8 characters."   // #nosec G101 -- a message, not a credential
	msgPasswordTooLong    = "Use at most 1024 characters." // #nosec G101 -- a message, not a credential
	msgNotSignedIn        = "You’re not logged in."
	msgBadRequest         = "The request wasn’t valid JSON with an email and a password."
	msgWrongPassword      = "That isn’t your current password. Check it and try again." // #nosec G101 -- a message, not a credential
	msgTooManyAttempts    = "Too many attempts. Try again in a few minutes."
	msgInternal           = "Something went wrong on our side. Try again in a moment."
)

// Authenticator is what the routes need from the auth package. An interface,
// so the health test can build a server without a database.
type Authenticator interface {
	Signup(ctx context.Context, email, password string) (auth.User, auth.Session, error)
	Login(ctx context.Context, email, password string) (auth.User, auth.Session, error)
	Logout(ctx context.Context, token string) error
	Authenticate(ctx context.Context, token string) (auth.User, time.Time, error)
	ChangePassword(ctx context.Context, userID int64, keepToken, current, next string) error
	DeleteAccount(ctx context.Context, userID int64, password string) error
}

type authRoutes struct {
	auth   Authenticator
	log    *slog.Logger
	secure bool
	limits limiters
}

func (a authRoutes) cookieName() string {
	if a.secure {
		return sessionCookieSecure
	}
	return sessionCookieInsecure
}

// setSessionCookie gives the browser the session token. HttpOnly keeps it
// away from JavaScript (so an injected script can't read it), Secure keeps
// it off plain http, and SameSite=Lax stops other sites' forms and fetches
// from sending it along (the first of two CSRF defences; see csrf.go).
func (a authRoutes) setSessionCookie(w http.ResponseWriter, token string) {
	// #nosec G124 -- Secure is on unless JOBPILOT_COOKIE_SECURE=false (local http only)
	http.SetCookie(w, &http.Cookie{
		Name:     a.cookieName(),
		Value:    token,
		Path:     "/",
		MaxAge:   int(auth.SessionTTL.Seconds()), // 30 days from now, again on renewal
		HttpOnly: true,
		Secure:   a.secure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (a authRoutes) clearSessionCookie(w http.ResponseWriter) {
	// #nosec G124 -- deletes the cookie; same attributes as setSessionCookie
	http.SetCookie(w, &http.Cookie{
		Name:     a.cookieName(),
		Value:    "",
		Path:     "/",
		MaxAge:   -1, // "Max-Age=0": delete it now
		HttpOnly: true,
		Secure:   a.secure,
		SameSite: http.SameSiteLaxMode,
	})
}

func (a authRoutes) token(r *http.Request) string {
	c, err := r.Cookie(a.cookieName())
	if err != nil {
		return ""
	}
	return c.Value
}

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type userJSON struct {
	Email string `json:"email"`
}

type sessionJSON struct {
	// nil (JSON null) when nobody is signed in.
	User *userJSON `json:"user"`
}

func (a authRoutes) signup(w http.ResponseWriter, r *http.Request) {
	var c credentials
	if !readJSON(w, r, &c) {
		return
	}
	emailKey := auth.NormalizeEmail(c.Email)
	// Before the password is hashed, and counted at once: hashing is what an
	// attacker would otherwise get for free, and a burst of requests would
	// otherwise all pass before the first was counted.
	taken, ok := reserve(w, probe{a.limits.byIP, ratelimit.ClientKey(r)}, probe{a.limits.byEmail, emailKey})
	if !ok {
		return
	}
	user, session, err := a.auth.Signup(r.Context(), c.Email, c.Password)
	a.settle(taken, emailKey, err, errors.Is(err, auth.ErrSignupRefused) || errors.Is(err, auth.ErrNotAllowed))
	switch {
	case errors.Is(err, auth.ErrInvalidEmail):
		writeError(w, http.StatusBadRequest, "invalid_email", msgInvalidEmail)
	case errors.Is(err, auth.ErrPasswordTooShort):
		writeError(w, http.StatusBadRequest, "password_too_short", msgPasswordTooShort)
	case errors.Is(err, auth.ErrPasswordTooLong):
		writeError(w, http.StatusBadRequest, "password_too_long", msgPasswordTooLong)
	case errors.Is(err, auth.ErrNotAllowed):
		writeError(w, http.StatusForbidden, "signup_closed", msgNotAllowed)
	case errors.Is(err, auth.ErrSignupRefused):
		writeError(w, http.StatusConflict, "signup_refused", msgSignupRefused)
	case err != nil:
		a.internalError(w, r, err)
	default:
		a.startSession(w, r, user, session)
	}
}

// settle decides what the attempts taken for a sign-in are worth. A failed
// guess (wrongGuess) keeps them. A success clears the email's count and gives
// back the address's attempt: its earlier failures stay, this one isn't added.
// Anything else says nothing about the password, so all of it is given back.
func (a authRoutes) settle(taken held, emailKey string, err error, wrongGuess bool) {
	switch {
	case wrongGuess:
	case err == nil:
		taken[0].Release()
		a.limits.byEmail.Reset(emailKey)
	default:
		taken.releaseAll()
	}
}

func (a authRoutes) login(w http.ResponseWriter, r *http.Request) {
	var c credentials
	if !readJSON(w, r, &c) {
		return
	}
	emailKey := auth.NormalizeEmail(c.Email)
	taken, ok := reserve(w, probe{a.limits.byIP, ratelimit.ClientKey(r)}, probe{a.limits.byEmail, emailKey})
	if !ok {
		return
	}
	user, session, err := a.auth.Login(r.Context(), c.Email, c.Password)
	a.settle(taken, emailKey, err, errors.Is(err, auth.ErrInvalidCredentials))
	switch {
	case errors.Is(err, auth.ErrInvalidCredentials):
		writeError(w, http.StatusUnauthorized, "invalid_credentials", msgInvalidCredentials)
	case err != nil:
		a.internalError(w, r, err)
	default:
		a.startSession(w, r, user, session)
	}
}

// startSession ends any session the browser already had, so a token planted
// before login (session fixation) never becomes a signed-in one, then hands
// over the new one.
func (a authRoutes) startSession(w http.ResponseWriter, r *http.Request, user auth.User, s auth.Session) {
	if err := a.auth.Logout(r.Context(), a.token(r)); err != nil {
		a.internalError(w, r, err)
		return
	}
	a.setSessionCookie(w, s.Token)
	writeJSON(w, http.StatusOK, sessionJSON{User: &userJSON{Email: user.Email}})
}

func (a authRoutes) logout(w http.ResponseWriter, r *http.Request) {
	if err := a.auth.Logout(r.Context(), a.token(r)); err != nil {
		a.internalError(w, r, err)
		return
	}
	a.clearSessionCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

// session answers "who is signed in?". The frontend asks on every page load,
// so "nobody" is a normal answer (200 with "user": null), not an error.
func (a authRoutes) session(w http.ResponseWriter, r *http.Request) {
	user, ok := userFrom(r.Context())
	if !ok {
		writeJSON(w, http.StatusOK, sessionJSON{})
		return
	}
	writeJSON(w, http.StatusOK, sessionJSON{User: &userJSON{Email: user.Email}})
}

type userKey struct{}

// loadSession is middleware: when the request carries a valid session
// cookie, it puts the user in the request's context, and renews the cookie
// when the session was renewed. A missing or expired session is not an
// error here; requireUser decides what needs one.
func (a authRoutes) loadSession(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := a.token(r)
		if token == "" {
			next.ServeHTTP(w, r)
			return
		}
		user, renewed, err := a.auth.Authenticate(r.Context(), token)
		switch {
		case errors.Is(err, auth.ErrNoSession):
			// Expired or ended elsewhere: tell the browser to drop it.
			a.clearSessionCookie(w)
		case err != nil:
			a.internalError(w, r, err)
			return
		default:
			if !renewed.IsZero() {
				a.setSessionCookie(w, token)
			}
			r = r.WithContext(context.WithValue(r.Context(), userKey{}, user))
		}
		next.ServeHTTP(w, r)
	})
}

// requireUser is middleware for routes that only a signed-in user may use.
// Later tickets put their routes behind it.
func requireUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, ok := userFrom(r.Context()); !ok {
			writeError(w, http.StatusUnauthorized, "not_signed_in", msgNotSignedIn)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// userFrom returns the signed-in user that loadSession stored, if any.
func userFrom(ctx context.Context) (auth.User, bool) {
	user, ok := ctx.Value(userKey{}).(auth.User)
	return user, ok
}

func (a authRoutes) internalError(w http.ResponseWriter, r *http.Request, err error) {
	a.log.ErrorContext(r.Context(), "request failed", "path", r.URL.Path, "err", err)
	writeError(w, http.StatusInternalServerError, "internal", msgInternal)
}

// readJSON decodes a small JSON body into v. It refuses bodies over 16 KiB
// and unknown fields, and writes the 400 itself when it fails.
func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	if err := decodeJSON(w, r, v, 16<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", msgBadRequest)
		return false
	}
	return true
}

// decodeJSON decodes a JSON body of at most maxBytes into v, refusing
// unknown fields. A body that is too large fails with *http.MaxBytesError.
func decodeJSON(w http.ResponseWriter, r *http.Request, v any, maxBytes int64) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	return dec.Decode(v)
}

// writeError sends the API's one error shape: {"error": "...", "code": "..."}.
// "error" is a sentence for people; "code" is for code.
func writeError(w http.ResponseWriter, status int, code, message string) {
	writeJSON(w, status, map[string]string{"error": message, "code": code})
}
