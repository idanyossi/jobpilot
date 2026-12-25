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

func TestBlocksAtMaxAndReopensAfterWindow(t *testing.T) {
	l, c := newTest(2, 10)
	l.Fail("a")
	if _, blocked := l.Check("a"); blocked {
		t.Fatal("blocked after one failure")
	}
	c.now = c.now.Add(20 * time.Second)
	l.Fail("a")
	wait, blocked := l.Check("a")
	if !blocked || wait != 40*time.Second {
		t.Fatalf("Check = %v, %v; want blocked for 40s", wait, blocked)
	}
	if _, blocked := l.Check("b"); blocked {
		t.Fatal("another key is blocked")
	}
	c.now = c.now.Add(40 * time.Second)
	if _, blocked := l.Check("a"); blocked {
		t.Fatal("still blocked after the window")
	}
	if l.Len() != 0 {
		t.Fatalf("Len = %d, want expired entries dropped", l.Len())
	}
}

func TestResetForgets(t *testing.T) {
	l, _ := newTest(1, 10)
	l.Fail("a")
	l.Reset("a")
	if _, blocked := l.Check("a"); blocked {
		t.Fatal("blocked after Reset")
	}
}

func TestMemoryHasACeiling(t *testing.T) {
	l, _ := newTest(1, 5)
	for i := range 100 {
		l.Fail(strconv.Itoa(i))
	}
	if l.Len() != 5 {
		t.Fatalf("Len = %d, want 5", l.Len())
	}
	// The oldest were forgotten, the newest kept.
	if _, blocked := l.Check("99"); !blocked {
		t.Fatal("newest key was forgotten")
	}
	if _, blocked := l.Check("0"); blocked {
		t.Fatal("oldest key was kept")
	}
}

func TestZeroMaxNeverBlocks(t *testing.T) {
	l, _ := newTest(0, 5)
	l.Fail("a")
	if _, blocked := l.Check("a"); blocked {
		t.Fatal("blocked with Max 0")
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
