package server_test

import (
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/server"
)

// These tests drive the rate limits through the HTTP API. The limits are
// small and the clock is the test's, so nothing sleeps.

const window = 10 * time.Minute

func limited(ip, email, user int) options {
	return options{limits: server.Limits{
		IPFailures: ip, EmailFailures: email, UserFailures: user, Window: window, MaxKeys: 100,
	}}
}

func expectLimited(t *testing.T, r response) {
	t.Helper()
	expectStatus(t, r, http.StatusTooManyRequests)
	if r.str("code") != "too_many_attempts" || r.str("error") == "" {
		t.Fatalf("body = %s, want the too_many_attempts error", r.raw)
	}
}

// failLoginsUntilLimited fails that many logins, then returns the next answer.
func (b *browser) failLoginsUntilLimited(email string, failures int) response {
	b.api.t.Helper()
	for range failures {
		expectStatus(b.api.t, b.login(email, "wrong password"), http.StatusUnauthorized)
	}
	return b.login(email, "wrong password")
}

func TestLoginIsLimitedPerEmail(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email}, limited(100, 3, 100))
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	other := a.browser()

	expectLimited(t, other.failLoginsUntilLimited(email, 3))
	// Even the right password waits: otherwise a guess could be tried at no cost.
	expectLimited(t, other.login(email, password))
	// Another email isn't affected.
	expectStatus(t, other.login(newEmail(), "wrong password"), http.StatusUnauthorized)
}

func TestTheEmailLimitSaysTheSameWhetherOrNotTheAccountExists(t *testing.T) {
	existing, unknown := newEmail(), newEmail()
	a := newAPI(t, []string{existing}, limited(100, 2, 100))
	expectStatus(t, a.browser().signup(existing, password), http.StatusOK)

	b := a.browser()
	got := func(email string) response { return b.failLoginsUntilLimited(email, 2) }
	r1, r2 := got(existing), got(unknown)
	expectLimited(t, r1)
	expectLimited(t, r2)
	if r1.raw != r2.raw {
		t.Fatalf("answers differ:\n%s\n%s", r1.raw, r2.raw)
	}
}

func TestEmailsAreCountedTheWayLoginReadsThem(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email}, limited(100, 2, 100))
	b := a.browser()
	expectStatus(t, b.login(email, "wrong password"), http.StatusUnauthorized)
	expectStatus(t, b.login("  "+email+"  ", "wrong password"), http.StatusUnauthorized)
	expectLimited(t, b.login(strings.ToUpper(email), "wrong password"))
}

func TestLoginIsLimitedPerIPAndHeadersDoNotDodgeIt(t *testing.T) {
	a := newAPI(t, nil, limited(3, 100, 100))
	b := a.browser()
	for i := range 3 {
		// A new "address" in X-Forwarded-For each time changes nothing.
		b.headers["X-Forwarded-For"] = "198.51.100." + strconv.Itoa(i)
		expectStatus(t, b.login(newEmail(), "wrong password"), http.StatusUnauthorized)
	}
	b.headers["X-Forwarded-For"] = "198.51.100.200"
	expectLimited(t, b.login(newEmail(), "wrong password"))
}

func TestTheLimitAnswersWithRetryAfterAndOpensAgainAfterTheWindow(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email}, limited(100, 2, 100))
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	other := a.browser()
	expectLimited(t, other.failLoginsUntilLimited(email, 2))

	res := other.login(email, password)
	if res.header.Get("Retry-After") != strconv.Itoa(int(window.Seconds())) {
		t.Fatalf("Retry-After = %q, want %d", res.header.Get("Retry-After"), int(window.Seconds()))
	}

	a.clock.Advance(window / 2)
	res = other.login(email, password)
	if res.header.Get("Retry-After") != strconv.Itoa(int(window.Seconds()/2)) {
		t.Fatalf("Retry-After after half the window = %q", res.header.Get("Retry-After"))
	}

	a.clock.Advance(window / 2)
	expectStatus(t, other.login(email, password), http.StatusOK)
}

func TestASuccessfulLoginClearsTheEmailsFailures(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email}, limited(100, 3, 100))
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	for range 2 {
		expectStatus(t, b.login(email, "wrong password"), http.StatusUnauthorized)
	}
	expectStatus(t, b.login(email, password), http.StatusOK)
	// Two more wrong ones are fine: the counter started over.
	for range 2 {
		expectStatus(t, b.login(email, "wrong password"), http.StatusUnauthorized)
	}
}

func TestSuccessfulLoginsDoNotCountTowardsTheLimit(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email}, limited(2, 2, 100))
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	for range 6 {
		expectStatus(t, b.login(email, password), http.StatusOK)
	}
}

func TestSignupIsLimitedToo(t *testing.T) {
	email := newEmail()
	// Guessing an existing account's password through signup counts the same.
	a := newAPI(t, []string{email}, limited(3, 100, 100))
	expectStatus(t, a.browser().signup(email, password), http.StatusOK)
	b := a.browser()
	for range 3 {
		expectStatus(t, b.signup(email, "wrong password"), http.StatusConflict)
	}
	expectLimited(t, b.signup(email, password))
	// Emails that aren't invited count as failures as well.
	c := newAPI(t, nil, limited(2, 100, 100)).browser()
	for range 2 {
		expectStatus(t, c.signup(newEmail(), password), http.StatusForbidden)
	}
	expectLimited(t, c.signup(newEmail(), password))
}

func TestWrongPasswordsAtSettingsAreLimitedPerUser(t *testing.T) {
	mine, theirs := newEmail(), newEmail()
	a := newAPI(t, []string{mine, theirs}, limited(100, 100, 3))
	me, them := a.browser(), a.browser()
	expectStatus(t, me.signup(mine, password), http.StatusOK)
	expectStatus(t, them.signup(theirs, password), http.StatusOK)

	// Both endpoints share one count: they guess the same password.
	expectStatus(t, me.changePassword("wrong 1", newPassword), http.StatusForbidden)
	expectStatus(t, me.deleteAccount("wrong 2"), http.StatusForbidden)
	expectStatus(t, me.changePassword("wrong 3", newPassword), http.StatusForbidden)
	expectLimited(t, me.changePassword(password, newPassword))
	expectLimited(t, me.deleteAccount(password))
	// Someone else is not affected.
	expectStatus(t, them.changePassword("wrong", newPassword), http.StatusForbidden)

	a.clock.Advance(window)
	expectStatus(t, me.changePassword(password, newPassword), http.StatusNoContent)
}

func TestARightPasswordAtSettingsClearsTheCount(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email}, limited(100, 100, 3))
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	for range 2 {
		expectStatus(t, b.changePassword("wrong", newPassword), http.StatusForbidden)
	}
	expectStatus(t, b.changePassword(password, newPassword), http.StatusNoContent)
	for range 2 {
		expectStatus(t, b.changePassword("wrong", password), http.StatusForbidden)
	}
}
