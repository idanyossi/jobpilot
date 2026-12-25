package server_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/auth"
	"github.com/idanyossi/jobpilot/backend/internal/server"
)

// gatedAuth is an Authenticator whose password checks wait until the test
// lets them go, so a test can hold many requests in the middle of "hashing"
// and count how many got that far. It needs no database.
type gatedAuth struct {
	entered atomic.Int32  // password checks started
	started chan struct{} // one send per check that started
	release chan struct{} // closed to let the checks finish
	result  error         // what each check answers
}

func newGatedAuth(result error) *gatedAuth {
	return &gatedAuth{started: make(chan struct{}, 1000), release: make(chan struct{}), result: result}
}

func (g *gatedAuth) check() error {
	g.entered.Add(1)
	g.started <- struct{}{}
	<-g.release
	return g.result
}

func (g *gatedAuth) Signup(context.Context, string, string) (auth.User, auth.Session, error) {
	return auth.User{}, auth.Session{}, g.check()
}

func (g *gatedAuth) Login(context.Context, string, string) (auth.User, auth.Session, error) {
	return auth.User{}, auth.Session{}, g.check()
}

func (g *gatedAuth) Logout(context.Context, string) error { return nil }

func (g *gatedAuth) Authenticate(context.Context, string) (auth.User, time.Time, error) {
	return auth.User{ID: 7, Email: "tal@example.com"}, time.Time{}, nil
}

func (g *gatedAuth) ChangePassword(context.Context, int64, string, string, string) error {
	return g.check()
}

func (g *gatedAuth) DeleteAccount(context.Context, int64, string) error { return g.check() }

func gatedServer(t *testing.T, g *gatedAuth, l server.Limits) *httptest.Server {
	t.Helper()
	l.Window, l.MaxKeys = time.Hour, 100
	h, err := server.New(server.Deps{
		Auth: g, Logger: slog.New(slog.NewTextHandler(io.Discard, nil)),
		CORSOrigins: []string{devOrigin}, Limits: l,
	})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv
}

func post(t *testing.T, srv *httptest.Server, path string, body any) int {
	t.Helper()
	data, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, srv.URL+path, bytes.NewReader(data))
	if err != nil {
		t.Error(err)
		return 0
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Sec-Fetch-Site", "same-origin")
	// #nosec G124 -- a request cookie: only name and value are sent
	req.AddCookie(&http.Cookie{Name: insecureCookie, Value: "any"})
	res, err := srv.Client().Do(req)
	if err != nil {
		t.Error(err)
		return 0
	}
	_ = res.Body.Close()
	return res.StatusCode
}

// burst sends n requests at once and holds them there: the ones over the
// limit answer 429 at once, and the rest wait inside the password check.
// It returns when exactly `limit` checks have started and all others have
// been refused, with the refused count; release then lets the rest finish.
func burst(t *testing.T, srv *httptest.Server, g *gatedAuth, path string, body any, n, limit int) (finish func() map[int]int) {
	t.Helper()
	statuses := make(chan int, n)
	var wg sync.WaitGroup
	for range n {
		wg.Go(func() { statuses <- post(t, srv, path, body) })
	}
	refused := 0
	for range n - limit {
		if s := <-statuses; s != http.StatusTooManyRequests {
			t.Fatalf("a request answered %d before any check finished, want 429", s)
		} else {
			refused++
		}
	}
	for range limit {
		<-g.started
	}
	if got := int(g.entered.Load()); got != limit {
		t.Fatalf("%d requests reached the password check, want %d", got, limit)
	}
	return func() map[int]int {
		close(g.release)
		wg.Wait()
		close(statuses)
		out := map[int]int{http.StatusTooManyRequests: refused}
		for s := range statuses {
			out[s]++
		}
		return out
	}
}

func TestConcurrentWrongPasswordsForOneEmailReachTheCheckNoMoreThanTheLimit(t *testing.T) {
	for _, path := range []string{"/api/auth/login", "/api/auth/signup"} {
		t.Run(path, func(t *testing.T) {
			wrong := auth.ErrInvalidCredentials
			if path == "/api/auth/signup" {
				wrong = auth.ErrSignupRefused
			}
			g := newGatedAuth(wrong)
			srv := gatedServer(t, g, server.Limits{IPFailures: 1000, EmailFailures: 3, UserFailures: 1000})
			finish := burst(t, srv, g, path, map[string]string{"email": "tal@example.com", "password": "x"}, 20, 3)
			finish()
			if got := g.entered.Load(); got != 3 {
				t.Fatalf("%d checks in the end, want 3", got)
			}
			// The three wrong guesses were kept: the next one is refused.
			if s := post(t, srv, path, map[string]string{"email": "tal@example.com", "password": "x"}); s != http.StatusTooManyRequests {
				t.Fatalf("after the burst: %d, want 429", s)
			}
		})
	}
}

func TestConcurrentLoginsFromOneAddressReachTheCheckNoMoreThanTheLimit(t *testing.T) {
	g := newGatedAuth(auth.ErrInvalidCredentials)
	srv := gatedServer(t, g, server.Limits{IPFailures: 4, EmailFailures: 1000, UserFailures: 1000})
	statuses := make(chan int, 30)
	var wg sync.WaitGroup
	for i := range 30 {
		wg.Go(func() {
			// A different email each time: only the address is shared.
			email := fmt.Sprintf("tal%d@example.com", i)
			statuses <- post(t, srv, "/api/auth/login", map[string]string{"email": email, "password": "x"})
		})
	}
	for range 26 {
		<-statuses
	}
	for range 4 {
		<-g.started
	}
	if got := g.entered.Load(); got != 4 {
		t.Fatalf("%d requests reached the check, want 4", got)
	}
	close(g.release)
	wg.Wait()
}

func TestConcurrentWrongPasswordsAtSettingsReachTheCheckNoMoreThanTheLimit(t *testing.T) {
	for _, tc := range []struct {
		path string
		body any
	}{
		{"/api/account/password", map[string]string{"currentPassword": "x", "newPassword": "a new password"}},
		{"/api/account/delete", map[string]string{"password": "x"}},
	} {
		t.Run(tc.path, func(t *testing.T) {
			g := newGatedAuth(auth.ErrWrongPassword)
			srv := gatedServer(t, g, server.Limits{IPFailures: 1000, EmailFailures: 1000, UserFailures: 2})
			finish := burst(t, srv, g, tc.path, tc.body, 15, 2)
			if got := finish()[http.StatusForbidden]; got != 2 {
				t.Fatalf("%d wrong-password answers, want 2", got)
			}
		})
	}
}

func TestAttemptsThatSayNothingAboutThePasswordAreGivenBack(t *testing.T) {
	g := newGatedAuth(auth.ErrInvalidEmail) // bad input, not a wrong guess
	close(g.release)
	srv := gatedServer(t, g, server.Limits{IPFailures: 2, EmailFailures: 2, UserFailures: 2})
	for range 10 {
		if s := post(t, srv, "/api/auth/signup", map[string]string{"email": "tal@example.com", "password": "x"}); s != http.StatusBadRequest {
			t.Fatalf("status %d, want 400", s)
		}
	}
	// So do a too-short new password and a bad body at Settings.
	g.result = auth.ErrPasswordTooShort
	for range 10 {
		if s := post(t, srv, "/api/account/password", map[string]string{"currentPassword": "x", "newPassword": "y"}); s != http.StatusBadRequest {
			t.Fatalf("status %d, want 400", s)
		}
	}
	for range 10 {
		if s := post(t, srv, "/api/account/delete", map[string]any{"nope": 1}); s != http.StatusBadRequest {
			t.Fatalf("status %d, want 400", s)
		}
	}
}

func TestSuccessesAreNotCountedAgainstTheAddress(t *testing.T) {
	g := newGatedAuth(nil)
	close(g.release)
	srv := gatedServer(t, g, server.Limits{IPFailures: 2, EmailFailures: 2, UserFailures: 2})
	for range 10 {
		// The fake answers success with no token, which is fine for the count.
		post(t, srv, "/api/auth/login", map[string]string{"email": "tal@example.com", "password": "x"})
	}
	g.result = auth.ErrInvalidCredentials
	for range 2 {
		if s := post(t, srv, "/api/auth/login", map[string]string{"email": "tal@example.com", "password": "x"}); s != http.StatusUnauthorized {
			t.Fatalf("status %d, want 401", s)
		}
	}
}
