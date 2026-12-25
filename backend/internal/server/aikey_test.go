package server_test

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/idanyossi/jobpilot/backend/internal/aikey"
)

// These tests drive the AI key API as the Settings page does. The provider
// is a fake: nothing here calls OpenAI, and every key is made up.

// Made-up keys, in no real provider's format.
const (
	keyOne = "demo-key-0123456789-WXYZ"
	keyTwo = "demo-key-9876543210-LMNO"
)

// fakeProvider answers key checks and remembers what it was asked.
type fakeProvider struct {
	mu    sync.Mutex
	err   error    // what the next checks answer; nil accepts the key
	calls []string // keys it was asked about
}

func (f *fakeProvider) Verify(_ context.Context, _ aikey.Provider, key string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, key)
	return f.err
}

func (f *fakeProvider) answer(err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.err = err
}

func (f *fakeProvider) callCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.calls)
}

// logBuffer collects the server's log lines.
type logBuffer struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (l *logBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}

func (l *logBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.String()
}

const keyPath = "/api/account/ai-key"

func (b *browser) putKey(key string) response {
	return b.do(http.MethodPut, keyPath, map[string]string{"provider": "openai", "key": key})
}

// userID is the signed-in user's id.
func userID(t *testing.T, b *browser) int64 {
	t.Helper()
	var id int64
	if err := b.api.pool.QueryRow(t.Context(), `SELECT id FROM users WHERE email = $1`, b.whoAmI().email()).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func expectNoKey(t *testing.T, r response, keys ...string) {
	t.Helper()
	for _, k := range keys {
		if k == "" {
			continue
		}
		if strings.Contains(r.raw, k) {
			t.Fatalf("the response contains a key: %s", r.raw)
		}
	}
}

func TestAKeyIsNotSetUntilTheUserSavesOne(t *testing.T) {
	b := signedIn(t)
	r := b.do(http.MethodGet, keyPath, nil)
	expectStatus(t, r, http.StatusOK)
	if r.body["configured"] != false || r.body["provider"] != nil || r.body["hint"] != nil {
		t.Fatalf("body = %s", r.raw)
	}
}

func TestSavingAKeyShowsOnlyTheProviderAndTheHint(t *testing.T) {
	b := signedIn(t)
	r := b.putKey(keyOne)
	expectStatus(t, r, http.StatusOK)
	if r.body["configured"] != true || r.body["provider"] != "openai" || r.body["hint"] != "…WXYZ" {
		t.Fatalf("body = %s", r.raw)
	}
	expectNoKey(t, r, keyOne)
	if len(r.body) != 3 {
		t.Fatalf("the answer has more than configured, provider and hint: %s", r.raw)
	}

	got := b.do(http.MethodGet, keyPath, nil)
	expectStatus(t, got, http.StatusOK)
	expectNoKey(t, got, keyOne)
	if got.body["hint"] != "…WXYZ" || got.body["provider"] != "openai" {
		t.Fatalf("body = %s", got.raw)
	}
	// Nothing else the page loads carries it either.
	expectNoKey(t, b.whoAmI(), keyOne)
	// The provider saw the key once, as typed.
	if calls := b.api.check.calls; len(calls) != 1 || calls[0] != keyOne {
		t.Fatalf("provider calls = %v", calls)
	}
}

func TestTheStoredKeyIsSealedToTheUser(t *testing.T) {
	b := signedIn(t)
	a := b.api
	expectStatus(t, b.putKey(keyOne), http.StatusOK)
	id := userID(t, b)

	var sealed []byte
	var hint, provider string
	if err := a.pool.QueryRow(t.Context(),
		`SELECT llm_api_key_enc, llm_api_key_hint, llm_provider FROM users WHERE id = $1`, id).
		Scan(&sealed, &hint, &provider); err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(sealed, []byte(keyOne)) || bytes.Contains(sealed, []byte("WXYZ")) {
		t.Fatal("the key is stored in the clear")
	}
	if hint != "…WXYZ" || provider != "openai" {
		t.Fatalf("hint %q, provider %q", hint, provider)
	}
	plain, err := a.box.Open(sealed, []byte("user:"+strconv.FormatInt(id, 10)))
	if err != nil || string(plain) != keyOne {
		t.Fatalf("opening with the user's id: %q, %v", plain, err)
	}

	// Copied onto another user's row, it cannot be opened.
	other := signedIn(t)
	otherID := userID(t, other)
	if _, err := a.pool.Exec(t.Context(), `
		UPDATE users SET llm_api_key_enc = $2, llm_api_key_hint = $3, llm_provider = $4 WHERE id = $1`,
		otherID, sealed, hint, provider); err != nil {
		t.Fatal(err)
	}
	if _, _, err := a.keys.Key(t.Context(), otherID); !errors.Is(err, aikey.ErrUnreadable) {
		t.Fatal("a key moved to another user opened")
	}
}

func TestAKeyTheProviderRefusesIsNotSaved(t *testing.T) {
	b := signedIn(t)
	b.api.check.answer(aikey.ErrRejected)
	r := b.putKey(keyOne)
	expectStatus(t, r, http.StatusUnprocessableEntity)
	if r.str("code") != "key_rejected" || r.str("error") == "" {
		t.Fatalf("body = %s", r.raw)
	}
	expectNoKey(t, r, keyOne)
	got := b.do(http.MethodGet, keyPath, nil)
	if got.body["configured"] != false {
		t.Fatalf("a refused key was saved: %s", got.raw)
	}
}

func TestAProviderThatCannotBeCheckedDoesNotMeanTheKeyIsWrong(t *testing.T) {
	b := signedIn(t)
	// Even an error that quotes the key must neither reach the page nor the log.
	b.api.check.answer(errors.New("Get https://x/v1/models: Authorization: Bearer " + keyOne + ": timeout"))
	r := b.putKey(keyOne)
	expectStatus(t, r, http.StatusBadGateway)
	if r.str("code") != "provider_unavailable" {
		t.Fatalf("body = %s", r.raw)
	}
	expectNoKey(t, r, keyOne)
	if b.do(http.MethodGet, keyPath, nil).body["configured"] != false {
		t.Fatal("an unchecked key was saved")
	}
	if strings.Contains(b.api.logs.String(), keyOne) {
		t.Fatalf("the log has the key: %s", b.api.logs.String())
	}
}

func TestSomethingThatCannotBeAKeyIsRefusedWithoutAskingTheProvider(t *testing.T) {
	b := signedIn(t)
	for _, bad := range []string{"", "   ", "short", "has a space inside the key text", strings.Repeat("k", 300), "démo-key-0123456789-WXYZ"} {
		r := b.putKey(bad)
		expectStatus(t, r, http.StatusBadRequest)
		if r.str("code") != "key_bad_format" {
			t.Fatalf("%q: body = %s", bad, r.raw)
		}
		expectNoKey(t, r, bad)
	}
	r := b.do(http.MethodPut, keyPath, map[string]string{"provider": "other", "key": keyOne})
	expectStatus(t, r, http.StatusBadRequest)
	if r.str("code") != "unknown_provider" {
		t.Fatalf("body = %s", r.raw)
	}
	if n := b.api.check.callCount(); n != 0 {
		t.Fatalf("the provider was called %d times", n)
	}
}

func TestPastedWhitespaceAroundTheKeyIsDropped(t *testing.T) {
	b := signedIn(t)
	expectStatus(t, b.putKey("  "+keyOne+"\n"), http.StatusOK)
	key, _, err := b.api.keys.Key(t.Context(), userID(t, b))
	if err != nil || key != keyOne {
		t.Fatalf("key %q, err %v", key, err)
	}
}

func TestReplacingAKeyKeepsTheOldOneWhenTheNewOneFails(t *testing.T) {
	b := signedIn(t)
	id := userID(t, b)
	expectStatus(t, b.putKey(keyOne), http.StatusOK)

	b.api.check.answer(aikey.ErrRejected)
	expectStatus(t, b.putKey(keyTwo), http.StatusUnprocessableEntity)
	b.api.check.answer(errors.New("timeout"))
	expectStatus(t, b.putKey(keyTwo), http.StatusBadGateway)
	got := b.do(http.MethodGet, keyPath, nil)
	if got.body["hint"] != "…WXYZ" {
		t.Fatalf("the old key was lost: %s", got.raw)
	}
	if key, _, err := b.api.keys.Key(t.Context(), id); err != nil || key != keyOne {
		t.Fatalf("key %q, err %v", key, err)
	}

	b.api.check.answer(nil)
	r := b.putKey(keyTwo)
	expectStatus(t, r, http.StatusOK)
	if r.body["hint"] != "…LMNO" {
		t.Fatalf("body = %s", r.raw)
	}
	expectNoKey(t, r, keyOne, keyTwo)
	if key, provider, err := b.api.keys.Key(t.Context(), id); err != nil || key != keyTwo || provider != aikey.OpenAI {
		t.Fatalf("key %q, provider %q, err %v", key, provider, err)
	}
}

func TestRemovingTheKeyDeletesIt(t *testing.T) {
	b := signedIn(t)
	id := userID(t, b)
	expectStatus(t, b.putKey(keyOne), http.StatusOK)
	expectStatus(t, b.do(http.MethodDelete, keyPath, nil), http.StatusNoContent)
	// Removing what is not there is fine.
	expectStatus(t, b.do(http.MethodDelete, keyPath, nil), http.StatusNoContent)

	if b.do(http.MethodGet, keyPath, nil).body["configured"] != false {
		t.Fatal("the key is still shown")
	}
	if _, _, err := b.api.keys.Key(t.Context(), id); !errors.Is(err, aikey.ErrNoKey) {
		t.Fatalf("err = %v", err)
	}
	var nulls bool
	if err := b.api.pool.QueryRow(t.Context(), `
		SELECT llm_api_key_enc IS NULL AND llm_api_key_hint IS NULL AND llm_provider IS NULL
		FROM users WHERE id = $1`, id).Scan(&nulls); err != nil || !nulls {
		t.Fatalf("columns not cleared: %v %v", nulls, err)
	}
}

func TestOnlySignedInUsersTouchKeys(t *testing.T) {
	b := newAPI(t, nil).browser()
	expectStatus(t, b.do(http.MethodGet, keyPath, nil), http.StatusUnauthorized)
	expectStatus(t, b.putKey(keyOne), http.StatusUnauthorized)
	expectStatus(t, b.do(http.MethodDelete, keyPath, nil), http.StatusUnauthorized)
}

func TestOneUsersKeyIsNotAnotherUsers(t *testing.T) {
	a := signedIn(t)
	expectStatus(t, a.putKey(keyOne), http.StatusOK)
	b := signedIn(t)
	if b.do(http.MethodGet, keyPath, nil).body["configured"] != false {
		t.Fatal("a new user sees a key")
	}
}

func TestDeletingAnAccountRemovesTheKey(t *testing.T) {
	b := signedIn(t)
	id := userID(t, b)
	expectStatus(t, b.putKey(keyOne), http.StatusOK)
	expectStatus(t, b.do(http.MethodPost, "/api/account/delete", map[string]string{"password": password}), http.StatusNoContent)
	var n int
	if err := b.api.pool.QueryRow(t.Context(), `SELECT count(*) FROM users WHERE id = $1`, id).Scan(&n); err != nil || n != 0 {
		t.Fatalf("user rows %d, err %v", n, err)
	}
	if _, _, err := b.api.keys.Key(t.Context(), id); !errors.Is(err, aikey.ErrNoKey) {
		t.Fatalf("err = %v", err)
	}
}

func TestNoKeyEverReachesTheLog(t *testing.T) {
	b := signedIn(t)
	expectStatus(t, b.putKey(keyOne), http.StatusOK)
	b.api.check.answer(aikey.ErrRejected)
	b.putKey(keyTwo)
	b.api.check.answer(nil)
	// A request the server cannot read, with the key inside it.
	b.do(http.MethodPut, keyPath, map[string]string{"provider": "openai", "key": keyTwo, "extra": keyTwo})
	b.do(http.MethodDelete, keyPath, nil)
	logs := b.api.logs.String()
	if logs == "" {
		t.Fatal("expected request log lines")
	}
	for _, k := range []string{keyOne, keyTwo, "WXYZ", "LMNO"} {
		if strings.Contains(logs, k) {
			t.Fatalf("the log contains %q:\n%s", k, logs)
		}
	}
}
