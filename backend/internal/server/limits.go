package server

import (
	"math"
	"net/http"
	"strconv"
	"time"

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

// probe is one limit to take an attempt from, and the key to take it by.
type probe struct {
	limiter *ratelimit.Limiter
	key     string
}

// held are the attempts taken by reserve, in the order of its probes.
type held []*ratelimit.Reservation

// releaseAll gives every attempt back: for a request that says nothing about
// the password (bad input, an internal error, a cancelled request).
func (h held) releaseAll() {
	for _, r := range h {
		r.Release()
	}
}

// reserve takes one attempt from every probe's limit before the expensive
// work starts, as one step per limit, so requests that arrive together can't
// all pass a check made before any is counted. If any limit is spent it
// gives back what it took, answers 429 and returns false. Every limit gives
// the same answer, so the response never tells which one was hit, or whether
// an email has an account.
func reserve(w http.ResponseWriter, probes ...probe) (held, bool) {
	var got held
	var wait time.Duration
	var refused bool
	for _, p := range probes {
		r, d, ok := p.limiter.Reserve(p.key)
		if !ok {
			refused, wait = true, max(wait, d)
			continue
		}
		got = append(got, r)
	}
	if refused {
		got.releaseAll()
		w.Header().Set("Retry-After", strconv.Itoa(int(math.Ceil(wait.Seconds()))))
		writeError(w, http.StatusTooManyRequests, "too_many_attempts", msgTooManyAttempts)
		return nil, false
	}
	return got, true
}
