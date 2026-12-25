package server

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"

	"github.com/idanyossi/jobpilot/backend/internal/auth"
)

// mountAccount adds the routes of the Settings page. The caller puts them
// behind requireUser.
func (a authRoutes) mountAccount(r chi.Router) {
	r.Post("/account/password", a.changePassword)
	r.Post("/account/delete", a.deleteAccount)
}

type passwordChange struct {
	CurrentPassword string `json:"currentPassword"`
	NewPassword     string `json:"newPassword"`
}

// changePassword answers 204. A wrong current password is a 403 with its own
// code, so the page can show it at that field; it says nothing else, as the
// caller is signed in as this user already.
func (a authRoutes) changePassword(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	userKey := strconv.FormatInt(user.ID, 10)
	taken, ok := reserve(w, probe{a.limits.byUser, userKey})
	if !ok {
		return
	}
	var c passwordChange
	if !readJSON(w, r, &c) {
		taken.releaseAll()
		return
	}
	err := a.auth.ChangePassword(r.Context(), user.ID, a.token(r), c.CurrentPassword, c.NewPassword)
	a.settleUser(taken, userKey, err)
	switch {
	case errors.Is(err, auth.ErrWrongPassword):
		writeError(w, http.StatusForbidden, "wrong_password", msgWrongPassword)
	case errors.Is(err, auth.ErrPasswordTooShort):
		writeError(w, http.StatusBadRequest, "password_too_short", msgPasswordTooShort)
	case errors.Is(err, auth.ErrPasswordTooLong):
		writeError(w, http.StatusBadRequest, "password_too_long", msgPasswordTooLong)
	case errors.Is(err, auth.ErrNoSession):
		writeError(w, http.StatusUnauthorized, "not_signed_in", msgNotSignedIn)
	case err != nil:
		a.internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

type accountDeletion struct {
	Password string `json:"password"`
}

// deleteAccount removes the signed-in user and everything they own, then
// clears the browser's cookie. The page asks for a typed confirmation before
// it calls this; the password is what the server checks.
func (a authRoutes) deleteAccount(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	userKey := strconv.FormatInt(user.ID, 10)
	taken, ok := reserve(w, probe{a.limits.byUser, userKey})
	if !ok {
		return
	}
	var d accountDeletion
	if !readJSON(w, r, &d) {
		taken.releaseAll()
		return
	}
	err := a.auth.DeleteAccount(r.Context(), user.ID, d.Password)
	a.settleUser(taken, userKey, err)
	switch {
	case errors.Is(err, auth.ErrWrongPassword):
		writeError(w, http.StatusForbidden, "wrong_password", msgWrongPassword)
	case errors.Is(err, auth.ErrNoSession):
		// Already gone: the outcome the caller wanted.
		a.clearSessionCookie(w)
		w.WriteHeader(http.StatusNoContent)
	case err != nil:
		a.internalError(w, r, err)
	default:
		a.clearSessionCookie(w)
		w.WriteHeader(http.StatusNoContent)
	}
}

// settleUser decides what the attempt taken at a Settings endpoint is worth:
// a wrong password keeps it, a right one clears the user's count, and
// anything else (a too-short new password, an internal error) gives it back.
func (a authRoutes) settleUser(taken held, userKey string, err error) {
	switch {
	case errors.Is(err, auth.ErrWrongPassword):
	case err == nil:
		a.limits.byUser.Reset(userKey)
	default:
		taken.releaseAll()
	}
}
