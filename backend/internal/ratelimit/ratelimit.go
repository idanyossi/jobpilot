// Package ratelimit counts failed attempts in memory and says when a key
// has had too many. JobPilot runs as one instance, so a map in memory is
// enough; nothing is stored on disk and a restart forgets everything.
//
// It is a fixed window per key: the window opens at a key's first failure
// and closes Window later. A key with Max failures in its open window is
// blocked until the window closes. Callers Check before doing expensive
// work (hashing a password), Fail after an attempt that failed, and Reset
// after one that succeeded.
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
	// Max is how many failures a key may have in one window. Below 1, the
	// limiter never blocks.
	Max int
	// Window is how long a key's failures count, from its first.
	Window time.Duration
	// MaxKeys caps how many keys are remembered, so the limiter can't be
	// used to fill memory. When it is full, the key whose window opened
	// first is forgotten.
	MaxKeys int
	// Now is the clock; tests pass one they can move. Default: time.Now.
	Now func() time.Time
}

// Limiter counts failures per key. It is safe for concurrent use.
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

// Check reports whether key is over the limit. When it is, retryAfter is how
// long until its window closes (at least one second).
func (l *Limiter) Check(key string) (retryAfter time.Duration, blocked bool) {
	if l.opts.Max < 1 {
		return 0, false
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.opts.Now()
	l.expire(now)
	el, ok := l.entries[key]
	if !ok {
		return 0, false
	}
	e := el.Value.(*entry)
	if e.failed < l.opts.Max {
		return 0, false
	}
	return max(e.opened.Add(l.opts.Window).Sub(now), time.Second), true
}

// Fail records one failed attempt for key.
func (l *Limiter) Fail(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.opts.Now()
	l.expire(now)
	if el, ok := l.entries[key]; ok {
		el.Value.(*entry).failed++
		return
	}
	for len(l.entries) >= l.opts.MaxKeys {
		l.remove(l.order.Front())
	}
	l.entries[key] = l.order.PushBack(&entry{key: key, failed: 1, opened: now})
}

// Reset forgets key's failures, for after a success.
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
