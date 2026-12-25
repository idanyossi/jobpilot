package server_test

import (
	"net/http"
	"testing"
)

// These tests drive the Settings page's API (see auth_test.go for helpers).

const newPassword = "an even better password"

func (b *browser) changePassword(current, next string) response {
	return b.do(http.MethodPost, "/api/account/password",
		map[string]string{"currentPassword": current, "newPassword": next})
}

func (b *browser) deleteAccount(pw string) response {
	return b.do(http.MethodPost, "/api/account/delete", map[string]string{"password": pw})
}

// another signs the same account in from a second browser.
func (b *browser) another(email, pw string) *browser {
	b.api.t.Helper()
	o := b.api.browser()
	expectStatus(b.api.t, o.login(email, pw), http.StatusOK)
	return o
}

func TestChangingThePasswordSignsOutOtherSessionsAndKeepsThisOne(t *testing.T) {
	email := newEmail()
	b := newAPI(t, []string{email}).browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	phone, laptop := b.another(email, password), b.another(email, password)

	expectStatus(t, b.changePassword(password, newPassword), http.StatusNoContent)

	expectSignedIn(t, b, email)
	expectSignedOut(t, phone)
	expectSignedOut(t, laptop)

	// The new password logs in; the old one no longer does.
	fresh := b.api.browser()
	expectStatus(t, fresh.login(email, password), http.StatusUnauthorized)
	expectStatus(t, fresh.login(email, newPassword), http.StatusOK)
}

func TestChangingThePasswordDoesNotTouchAnotherUsersSessions(t *testing.T) {
	mine, theirs := newEmail(), newEmail()
	a := newAPI(t, []string{mine, theirs})
	me, them := a.browser(), a.browser()
	expectStatus(t, me.signup(mine, password), http.StatusOK)
	expectStatus(t, them.signup(theirs, password), http.StatusOK)

	expectStatus(t, me.changePassword(password, newPassword), http.StatusNoContent)

	expectSignedIn(t, them, theirs)
}

func TestAWrongCurrentPasswordChangesNothing(t *testing.T) {
	email := newEmail()
	b := newAPI(t, []string{email}).browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	other := b.another(email, password)

	r := b.changePassword("not my password", newPassword)
	expectStatus(t, r, http.StatusForbidden)
	if r.str("code") != "wrong_password" {
		t.Fatalf("code = %q, want wrong_password", r.str("code"))
	}
	// The same answer, whatever else is wrong with the request, reveals nothing
	// about the account beyond what the caller already knows.
	expectStatus(t, b.changePassword(string(make([]byte, 2000)), newPassword), http.StatusForbidden)

	expectSignedIn(t, other, email) // its session survived
	expectStatus(t, b.api.browser().login(email, password), http.StatusOK)
}

func TestTheNewPasswordMeetsTheSignupMinimum(t *testing.T) {
	email := newEmail()
	b := newAPI(t, []string{email}).browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	other := b.another(email, password)

	r := b.changePassword(password, "short")
	expectStatus(t, r, http.StatusBadRequest)
	if r.str("code") != "password_too_short" {
		t.Fatalf("code = %q", r.str("code"))
	}
	r = b.changePassword(password, string(make([]byte, 1025)))
	expectStatus(t, r, http.StatusBadRequest)
	if r.str("code") != "password_too_long" {
		t.Fatalf("code = %q", r.str("code"))
	}
	expectSignedIn(t, other, email) // nothing changed
	expectStatus(t, b.api.browser().login(email, password), http.StatusOK)
}

func TestAccountRoutesNeedASignedInUser(t *testing.T) {
	b := newAPI(t, nil).browser()
	expectStatus(t, b.changePassword(password, newPassword), http.StatusUnauthorized)
	expectStatus(t, b.deleteAccount(password), http.StatusUnauthorized)
}

func TestAWrongPasswordKeepsTheAccount(t *testing.T) {
	email := newEmail()
	b := newAPI(t, []string{email}).browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	d := doc(b.addDocument("Resume", "resume", resume))

	r := b.deleteAccount("not my password")
	expectStatus(t, r, http.StatusForbidden)
	if r.str("code") != "wrong_password" {
		t.Fatalf("code = %q", r.str("code"))
	}
	expectSignedIn(t, b, email)
	b.get(d)
}
