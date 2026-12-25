package ratelimit

import (
	"net/http"
	"strconv"
	"testing"
	"time"
)

type clock struct{ now time.Time }

func (c *clock) Now() time.Time { return c.now }

func newTest(failures, keys int) (*Limiter, *clock) {
	c := &clock{now: time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)}
	return New(Options{Max: failures, Window: time.Minute, MaxKeys: keys, Now: c.Now}), c
}

func TestReserveRefusesAtMaxAndReopensAfterWindow(t *testing.T) {
	l, c := newTest(2, 10)
	for range 2 {
		if _, _, ok := l.Reserve("a"); !ok {
			t.Fatal("refused before the limit")
		}
		c.now = c.now.Add(10 * time.Second)
	}
	_, wait, ok := l.Reserve("a")
	if ok || wait != 40*time.Second {
		t.Fatalf("Reserve = %v, %v; want refused for 40s", wait, ok)
	}
	if _, _, ok := l.Reserve("b"); !ok {
		t.Fatal("another key is refused")
	}
	c.now = c.now.Add(40 * time.Second)
	if _, _, ok := l.Reserve("a"); !ok {
		t.Fatal("still refused after the window")
	}
}

func TestReleaseGivesTheAttemptBack(t *testing.T) {
	l, _ := newTest(1, 10)
	r, _, _ := l.Reserve("a")
	if _, _, ok := l.Reserve("a"); ok {
		t.Fatal("second attempt allowed")
	}
	r.Release()
	r.Release() // twice changes nothing
	if l.Len() != 0 {
		t.Fatalf("Len = %d, want the emptied entry dropped", l.Len())
	}
	r2, _, ok := l.Reserve("a")
	if !ok {
		t.Fatal("refused after Release")
	}
	r.Release() // an old reservation must not free the new one
	if _, _, ok := l.Reserve("a"); ok {
		t.Fatal("a stale Release freed another reservation")
	}
	_ = r2
}

func TestReleaseIsSafeAfterTheEntryIsGone(t *testing.T) {
	l, c := newTest(2, 2)
	// Window closed, and the key has a newer entry.
	old, _, _ := l.Reserve("a")
	c.now = c.now.Add(time.Minute)
	fresh, _, _ := l.Reserve("a")
	old.Release()
	if _, _, ok := l.Reserve("a"); !ok {
		t.Fatal("the fresh entry lost its second attempt")
	}
	if _, _, ok := l.Reserve("a"); ok {
		t.Fatal("the stale Release freed an attempt of the fresh entry")
	}
	// Reset, then evicted.
	l.Reset("a")
	fresh.Release()
	r, _, _ := l.Reserve("b")
	l.Reserve("c")
	l.Reserve("d") // evicts b
	r.Release()
	if l.Len() != 2 {
		t.Fatalf("Len = %d, want 2", l.Len())
	}
	var nilReservation *Reservation
	nilReservation.Release()
}

func TestResetForgets(t *testing.T) {
	l, _ := newTest(1, 10)
	r, _, _ := l.Reserve("a")
	l.Reset("a")
	if _, _, ok := l.Reserve("a"); !ok {
		t.Fatal("refused after Reset")
	}
	r.Release()
}

func TestMemoryHasACeiling(t *testing.T) {
	l, _ := newTest(1, 5)
	for i := range 100 {
		l.Reserve(strconv.Itoa(i))
	}
	if l.Len() != 5 {
		t.Fatalf("Len = %d, want 5", l.Len())
	}
	// The oldest were forgotten, the newest kept.
	if _, _, ok := l.Reserve("99"); ok {
		t.Fatal("newest key was forgotten")
	}
	if _, _, ok := l.Reserve("0"); !ok {
		t.Fatal("oldest key was kept")
	}
}

func TestZeroMaxNeverBlocks(t *testing.T) {
	l, _ := newTest(0, 5)
	for range 5 {
		if _, _, ok := l.Reserve("a"); !ok {
			t.Fatal("refused with Max 0")
		}
	}
}

func TestClientKey(t *testing.T) {
	for addr, want := range map[string]string{
		"203.0.113.9:5555":                     "203.0.113.9",
		"[::ffff:203.0.113.9]:5555":            "203.0.113.9",
		"[2001:db8:1:2:aaaa:bbbb:cccc:dddd]:1": "2001:db8:1:2::/64",
		"[2001:db8:1:2::1]:1":                  "2001:db8:1:2::/64",
		"[fe80::1%eth0]:1":                     "fe80::/64",
	} {
		r := &http.Request{RemoteAddr: addr, Header: http.Header{"X-Forwarded-For": {"198.51.100.1"}}}
		if got := ClientKey(r); got != want {
			t.Errorf("ClientKey(%q) = %q, want %q", addr, got, want)
		}
	}
}
