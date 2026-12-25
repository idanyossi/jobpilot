// Package ratelimit counts attempts in memory and refuses a key that has had
// too many. JobPilot runs as one instance, so a map in memory is enough;
// nothing is stored on disk and a restart forgets everything.
//
// It is a fixed window per key: the window opens at a key's first attempt
// and closes Window later. Counting and checking are one step, Reserve: it
// takes one of the key's Max attempts before the expensive work (hashing a
// password) starts, or refuses. Requests that arrive together therefore can't
// all slip past a check made before any of them is counted. Afterwards the
// caller keeps the reservation when the attempt failed, Releases it when the
// attempt said nothing about the password, and Resets the key on a success.
package ratelimit

import (
	"container/list"
	"net"
	"net/http"
	"net/netip"
	"sync"
	"time"
)

// Options configure a Limiter.
type Options struct {
	// Max is how many attempts a key may have in one window. Below 1, the
	// limiter never blocks.
	Max int
	// Window is how long a key's attempts count, from its first.
	Window time.Duration
	// MaxKeys caps how many keys are remembered, so the limiter can't be
	// used to fill memory. When it is full, the key whose window opened
	// first is forgotten.
	MaxKeys int
	// Now is the clock; tests pass one they can move. Default: time.Now.
	Now func() time.Time
}

// Limiter counts attempts per key. It is safe for concurrent use.
type Limiter struct {
	opts Options

	mu      sync.Mutex
	entries map[string]*list.Element
	// order holds entries by when their window opened, oldest at the front.
	// Windows are all the same length, so it is also the order they end in,
	// and expired entries can be dropped from the front alone.
	order *list.List
}

type entry struct {
	key    string
	failed int
	opened time.Time
}

// New returns an empty Limiter.
func New(o Options) *Limiter {
	if o.Now == nil {
		o.Now = time.Now
	}
	if o.MaxKeys < 1 {
		o.MaxKeys = 10_000
	}
	return &Limiter{opts: o, entries: map[string]*list.Element{}, order: list.New()}
}

// Reservation is one attempt taken from a key by Reserve.
type Reservation struct {
	l    *Limiter
	e    *entry
	done bool
}

// Reserve takes one attempt from key. When the key has no attempts left it
// refuses (ok is false) and retryAfter is how long until its window closes (at
// least one second). The reservation counts until it is Released.
func (l *Limiter) Reserve(key string) (r *Reservation, retryAfter time.Duration, ok bool) {
	if l.opts.Max < 1 {
		return nil, 0, true
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.opts.Now()
	l.expire(now)
	if el, found := l.entries[key]; found {
		e := el.Value.(*entry)
		if e.failed >= l.opts.Max {
			return nil, max(e.opened.Add(l.opts.Window).Sub(now), time.Second), false
		}
		e.failed++
		return &Reservation{l: l, e: e}, 0, true
	}
	for len(l.entries) >= l.opts.MaxKeys {
		l.remove(l.order.Front())
	}
	e := &entry{key: key, failed: 1, opened: now}
	l.entries[key] = l.order.PushBack(e)
	return &Reservation{l: l, e: e}, 0, true
}

// Release gives the attempt back, for an attempt that told nothing about the
// password (bad input, an internal error, a cancelled request). It does
// nothing if the reservation was released already, or if its key has since
// expired, been evicted or been Reset: those entries are gone, and a newer
// entry for the same key is not this reservation's to change.
func (r *Reservation) Release() {
	if r == nil {
		return
	}
	l := r.l
	l.mu.Lock()
	defer l.mu.Unlock()
	if r.done {
		return
	}
	r.done = true
	el, found := l.entries[r.e.key]
	if !found || el.Value.(*entry) != r.e {
		return
	}
	if r.e.failed--; r.e.failed <= 0 {
		l.remove(el)
	}
}

// Reset forgets key's attempts, for after a success.
func (l *Limiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if el, ok := l.entries[key]; ok {
		l.remove(el)
	}
}

// Len is how many keys are remembered.
func (l *Limiter) Len() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.expire(l.opts.Now())
	return len(l.entries)
}

// expire drops every entry whose window has closed. The caller holds mu.
func (l *Limiter) expire(now time.Time) {
	for el := l.order.Front(); el != nil; el = l.order.Front() {
		if now.Before(el.Value.(*entry).opened.Add(l.opts.Window)) {
			return
		}
		l.remove(el)
	}
}

func (l *Limiter) remove(el *list.Element) {
	delete(l.entries, el.Value.(*entry).key)
	l.order.Remove(el)
}

// ClientKey is the key for the address a request came from: the address of
// the connection itself. Headers such as X-Forwarded-For are ignored on
// purpose: anyone can send them, so trusting them would let a caller pick a
// new "address" for every attempt. (When a reverse proxy is put in front, the
// trusted proxy's address will have to be configured and read here.)
//
// IPv6 addresses are grouped by /64, the smallest block a provider hands to
// one customer, so one machine can't use its whole block to dodge the limit.
func ClientKey(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	addr, err := netip.ParseAddr(host)
	if err != nil {
		return host
	}
	addr = addr.Unmap().WithZone("")
	if addr.Is6() {
		p, _ := addr.Prefix(64)
		return p.String()
	}
	return addr.String()
}
