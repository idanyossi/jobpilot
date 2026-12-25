package server

import (
	"errors"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/auth"
	"github.com/idanyossi/jobpilot/backend/internal/ratelimit"
)

// Limits are the rate limits on failed password attempts. A Failures value
// below 1 turns that limit off. All limits count in memory (JobPilot runs as
// one instance), so a restart forgets them.
type Limits struct {
	// IPFailures: failed logins and signups from one address (one /64 for
	// IPv6) per Window.
	IPFailures int
	// EmailFailures: failed logins and signups for one email per Window,
	// wherever they come from.
	EmailFailures int
	// UserFailures: wrong passwords at the Settings endpoints, per signed-in
	// user per Window.
	UserFailures int
	Window       time.Duration
	// MaxKeys caps the addresses, emails and users each limit remembers.
	MaxKeys int
	// Now is the clock; tests pass one they can move. Default: time.Now.
	Now func() time.Time
}

// limiters are the three counters the routes use. The email and address
// limits are shared by login and signup: signup with an existing email and a
// wrong password is a password guess like any other.
type limiters struct {
	byIP, byEmail, byUser *ratelimit.Limiter
}

func newLimiters(l Limits) limiters {
	mk := func(failures int) *ratelimit.Limiter {
		return ratelimit.New(ratelimit.Options{Max: failures, Window: l.Window, MaxKeys: l.MaxKeys, Now: l.Now})
	}
	return limiters{byIP: mk(l.IPFailures), byEmail: mk(l.EmailFailures), byUser: mk(l.UserFailures)}
}

// probe is one limit to look up and the key to look it up by.
type probe struct {
	limiter *ratelimit.Limiter
	key     string
}

// blocked answers 429 and returns true when any probe is over its limit.
// Every limit gives the same answer, so the response never tells which one
// was hit, or whether an email has an account.
func blocked(w http.ResponseWriter, probes ...probe) bool {
	var wait time.Duration
	var over bool
	for _, p := range probes {
		if d, ok := p.limiter.Check(p.key); ok {
			over, wait = true, max(wait, d)
		}
	}
	if !over {
		return false
	}
	w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
	writeError(w, http.StatusTooManyRequests, "too_many_attempts", msgTooManyAttempts)
	return true
}

// failed counts one failed sign-in against an address and an email.
func (l limiters) failed(ipKey, emailKey string) {
	l.byIP.Fail(ipKey)
	l.byEmail.Fail(emailKey)
}

// checked counts a wrong password at a Settings endpoint against the user,
// and forgets earlier ones when the password was right.
func (l limiters) checked(userKey string, err error) {
	switch {
	case errors.Is(err, auth.ErrWrongPassword):
		l.byUser.Fail(userKey)
	case err == nil:
		l.byUser.Reset(userKey)
	}
}
