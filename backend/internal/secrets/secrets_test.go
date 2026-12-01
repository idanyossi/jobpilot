package secrets

import (
	"bytes"
	"crypto/rand"
	"errors"
	"testing"
)

func newBox(t *testing.T) *Box {
	t.Helper()
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		t.Fatal(err)
	}
	b, err := New(key)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func TestRoundTrip(t *testing.T) {
	b := newBox(t)
	sealed, err := b.Seal([]byte("sk-test-1234"), []byte("user:1"))
	if err != nil {
		t.Fatal(err)
	}
	got, err := b.Open(sealed, []byte("user:1"))
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(got, []byte("sk-test-1234")) {
		t.Fatalf("got %q", got)
	}
}

func TestWrongContextFails(t *testing.T) {
	b := newBox(t)
	sealed, _ := b.Seal([]byte("secret"), []byte("user:1"))
	if _, err := b.Open(sealed, []byte("user:2")); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid, got %v", err)
	}
}

func TestTamperFails(t *testing.T) {
	b := newBox(t)
	sealed, _ := b.Seal([]byte("secret"), nil)
	sealed[len(sealed)-1] ^= 0xff
	if _, err := b.Open(sealed, nil); !errors.Is(err, ErrInvalid) {
		t.Fatalf("expected ErrInvalid, got %v", err)
	}
}

func TestBadKeyLength(t *testing.T) {
	if _, err := New([]byte("short")); err == nil {
		t.Fatal("expected error for short key")
	}
}

func TestHint(t *testing.T) {
	if got := Hint("sk-abcdefgh"); got != "…efgh" {
		t.Fatalf("got %q", got)
	}
	if got := Hint("abc"); got != "…" {
		t.Fatalf("got %q", got)
	}
}
