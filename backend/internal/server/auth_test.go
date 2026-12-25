package server_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/idanyossi/jobpilot/backend/internal/aikey"
	"github.com/idanyossi/jobpilot/backend/internal/auth"
	"github.com/idanyossi/jobpilot/backend/internal/db"
	"github.com/idanyossi/jobpilot/backend/internal/experience"
	"github.com/idanyossi/jobpilot/backend/internal/matching"
	"github.com/idanyossi/jobpilot/backend/internal/postings"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
	"github.com/idanyossi/jobpilot/backend/internal/secrets"
	"github.com/idanyossi/jobpilot/backend/internal/server"
	"github.com/idanyossi/jobpilot/backend/internal/testdb"
)

// These tests drive the API the way the browser does: JSON over HTTPS to a
// real server, against a real Postgres, carrying the session cookie from one
// request to the next. They need DATABASE_URL (see testdb).

const (
	secureCookie   = "__Host-jobpilot_session"
	insecureCookie = "jobpilot_session"
	devOrigin      = "http://localhost:5173"
	password       = "correct horse battery"
)

// clock is a time source the test moves forward by hand.
type clock struct {
	mu  sync.Mutex
	now time.Time
}

func (c *clock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *clock) Advance(d time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.now = c.now.Add(d)
}

type api struct {
	t       *testing.T
	srv     *httptest.Server
	pool    *pgxpool.Pool
	store   *experience.Store
	matches *matching.Store
	clock   *clock
	cookie  string // the session cookie's name
	keys    *aikey.Store
	box     *secrets.Box
	check   *fakeProvider // what the key check answers
	logs    *logBuffer
}

type options struct {
	insecureCookie bool
	pool           *pgxpool.Pool // default: sharedPool
	searchWith     rag.Embedder  // default: rag.FakeEmbedder
	limits         server.Limits // default: none; its clock is the test clock
}

var (
	poolOnce sync.Once
	pool     *pgxpool.Pool
	poolErr  error
)

// sharedPool connects and migrates once for the whole package.
func sharedPool(t *testing.T) *pgxpool.Pool {
	url := testdb.URL(t)
	poolOnce.Do(func() {
		ctx := context.Background()
		pool, poolErr = db.Connect(ctx, url)
		if poolErr == nil {
			_, poolErr = db.Migrate(ctx, pool)
		}
	})
	if poolErr != nil {
		t.Fatal(poolErr)
	}
	return pool
}

// newAPI starts a server whose signup allowlist holds the given emails.
func newAPI(t *testing.T, allow []string, opts ...options) *api {
	t.Helper()
	p := sharedPool(t)
	var o options
	if len(opts) > 0 {
		o = opts[0]
	}
	if o.pool != nil {
		p = o.pool
	}
	if o.searchWith == nil {
		o.searchWith = rag.FakeEmbedder{}
	}
	c := &clock{now: time.Now()}
	svc, err := auth.NewService(p, auth.Options{SignupAllowlist: allow, Now: c.Now})
	if err != nil {
		t.Fatal(err)
	}
	store := experience.NewStore(p)
	box, err := secrets.New(bytes.Repeat([]byte{7}, 32))
	if err != nil {
		t.Fatal(err)
	}
	provider := &fakeProvider{}
	keys := aikey.NewStore(p, box, provider)
	logs := &logBuffer{}
	if o.limits.Now == nil {
		o.limits.Now = c.Now
	}
	matches := matching.NewStore(p, o.searchWith.Model())
	h, err := server.New(server.Deps{
		DB:           p,
		Auth:         svc,
		Experience:   store,
		Postings:     postings.NewStore(p, matches),
		Matches:      matches,
		Search:       experience.NewSearcher(store, o.searchWith),
		AIKey:        keys,
		Logger:       slog.New(slog.NewTextHandler(logs, nil)),
		CORSOrigins:  []string{devOrigin},
		CookieSecure: !o.insecureCookie,
		Limits:       o.limits,
	})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewTLSServer(h)
	t.Cleanup(srv.Close)
	name := secureCookie
	if o.insecureCookie {
		name = insecureCookie
	}
	return &api{t: t, srv: srv, pool: p, store: store, matches: matches, clock: c, cookie: name, keys: keys, box: box, check: provider, logs: logs}
}

// newEmail returns an address no other test uses, so tests can share a database.
func newEmail() string {
	return "tal-" + strings.ToLower(rand.Text()) + "@example.com"
}

// browser keeps one browser's session cookie between requests.
type browser struct {
	api     *api
	session string
	headers map[string]string
}

func (a *api) browser() *browser {
	// What a browser sends for a request the page itself makes.
	return &browser{api: a, headers: map[string]string{"Sec-Fetch-Site": "same-origin"}}
}

type response struct {
	status  int
	body    map[string]any
	raw     string
	cookies []*http.Cookie
	header  http.Header
}

func (r response) str(key string) string {
	s, _ := r.body[key].(string)
	return s
}

func (r response) email() string {
	user, _ := r.body["user"].(map[string]any)
	email, _ := user["email"].(string)
	return email
}

// sessionCookie is the Set-Cookie for the session in this response, if any.
func (r response) sessionCookie(name string) *http.Cookie {
	for _, c := range r.cookies {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func (b *browser) do(method, path string, body any) response {
	t := b.api.t
	t.Helper()
	var reader io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		reader = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(t.Context(), method, b.api.srv.URL+path, reader)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", "application/json")
	for k, v := range b.headers {
		req.Header.Set(k, v)
	}
	if b.session != "" {
		// #nosec G124 -- a request cookie: only name and value are sent
		req.AddCookie(&http.Cookie{Name: b.api.cookie, Value: b.session})
	}
	res, err := b.api.srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	out := response{status: res.StatusCode, raw: string(raw), cookies: res.Cookies(), header: res.Header}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &out.body); err != nil {
			t.Fatalf("%s %s: body is not JSON: %q", method, path, raw)
		}
	}
	// Keep or drop the cookie, as a browser would.
	if c := out.sessionCookie(b.api.cookie); c != nil {
		if c.MaxAge < 0 {
			b.session = ""
		} else {
			b.session = c.Value
		}
	}
	return out
}

func (b *browser) signup(email, pw string) response {
	return b.do(http.MethodPost, "/api/auth/signup", map[string]string{"email": email, "password": pw})
}

func (b *browser) login(email, pw string) response {
	return b.do(http.MethodPost, "/api/auth/login", map[string]string{"email": email, "password": pw})
}

func (b *browser) whoAmI() response { return b.do(http.MethodGet, "/api/auth/session", nil) }

func expectStatus(t *testing.T, r response, want int) {
	t.Helper()
	if r.status != want {
		t.Fatalf("status = %d, want %d (body %s)", r.status, want, r.raw)
	}
}

func expectSignedIn(t *testing.T, b *browser, email string) {
	t.Helper()
	r := b.whoAmI()
	expectStatus(t, r, http.StatusOK)
	if r.email() != email {
		t.Fatalf("signed in as %q, want %q", r.email(), email)
	}
}

func expectSignedOut(t *testing.T, b *browser) {
	t.Helper()
	r := b.whoAmI()
	expectStatus(t, r, http.StatusOK)
	if user, ok := r.body["user"]; !ok || user != nil {
		t.Fatalf("want \"user\": null, got %s", r.raw)
	}
}

func TestSignupWithAnAllowlistedEmailSignsIn(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})
	b := a.browser()

	// The allowlist ignores case and spaces, and the account is stored lowercased.
	r := b.signup("  "+strings.ToUpper(email)+" ", password)

	expectStatus(t, r, http.StatusOK)
	if r.email() != email {
		t.Fatalf("user = %q, want %q", r.email(), email)
	}
	c := r.sessionCookie(secureCookie)
	if c == nil {
		t.Fatalf("no %s cookie in %v", secureCookie, r.cookies)
	}
	if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteLaxMode || c.Path != "/" || c.Domain != "" {
		t.Fatalf("cookie attributes: %+v", c)
	}
	if c.MaxAge != int((30 * 24 * time.Hour).Seconds()) {
		t.Fatalf("Max-Age = %d, want 30 days", c.MaxAge)
	}
	expectSignedIn(t, b, email)
}

func TestSignupWithAnotherEmailSaysAccountsArentOpen(t *testing.T) {
	a := newAPI(t, []string{newEmail()})
	b := a.browser()

	r := b.signup(newEmail(), password)

	expectStatus(t, r, http.StatusForbidden)
	if r.str("code") != "signup_closed" || !strings.Contains(r.str("error"), "Accounts aren’t open yet") {
		t.Fatalf("body = %s", r.raw)
	}
	if len(r.cookies) != 0 {
		t.Fatalf("set cookies %v", r.cookies)
	}
	expectSignedOut(t, b)
}

func TestSignupWithAnEmailThatHasAnAccount(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})
	expectStatus(t, a.browser().signup(email, password), http.StatusOK)

	t.Run("a different password is refused without saying the account exists", func(t *testing.T) {
		b := a.browser()
		r := b.signup(email, "another password")

		expectStatus(t, r, http.StatusConflict)
		if r.str("code") != "signup_refused" {
			t.Fatalf("body = %s", r.raw)
		}
		for _, leak := range []string{"exists", "taken", "registered", "in use"} {
			if strings.Contains(strings.ToLower(r.str("error")), leak) {
				t.Fatalf("message %q says %q", r.str("error"), leak)
			}
		}
		expectSignedOut(t, b)
	})

	t.Run("the right password signs its owner in", func(t *testing.T) {
		b := a.browser()
		expectStatus(t, b.signup(email, password), http.StatusOK)
		expectSignedIn(t, b, email)
	})
}

func TestSignupChecksTheEmailAndPassword(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})

	cases := []struct {
		name, email, password, code string
	}{
		{"malformed email", "name@example", password, "invalid_email"},
		{"short password", email, "1234567", "password_too_short"},
		{"long password", email, strings.Repeat("x", 1025), "password_too_long"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := a.browser().signup(tc.email, tc.password)
			expectStatus(t, r, http.StatusBadRequest)
			if r.str("code") != tc.code {
				t.Fatalf("code = %q, want %q", r.str("code"), tc.code)
			}
		})
	}

	t.Run("a body that isn't the expected JSON", func(t *testing.T) {
		r := a.browser().do(http.MethodPost, "/api/auth/signup", map[string]string{"email": email, "pass": "x"})
		expectStatus(t, r, http.StatusBadRequest)
	})
}

func TestLoginGivesOneErrorForAnUnknownEmailAndAWrongPassword(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})
	expectStatus(t, a.browser().signup(email, password), http.StatusOK)

	unknown := a.browser().login(newEmail(), password)
	wrong := a.browser().login(email, "wrong password")

	expectStatus(t, unknown, http.StatusUnauthorized)
	if unknown.raw != wrong.raw || unknown.status != wrong.status {
		t.Fatalf("unknown email: %d %s\nwrong password: %d %s", unknown.status, unknown.raw, wrong.status, wrong.raw)
	}
	if len(unknown.cookies)+len(wrong.cookies) != 0 {
		t.Fatal("a failed login set a cookie")
	}
}

func TestLoginAndLogout(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})
	expectStatus(t, a.browser().signup(email, password), http.StatusOK)

	b := a.browser()
	expectSignedOut(t, b)
	r := b.login(strings.ToUpper(email), password)
	expectStatus(t, r, http.StatusOK)
	if c := r.sessionCookie(secureCookie); c == nil || !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteLaxMode {
		t.Fatalf("login cookie: %+v", c)
	}
	expectSignedIn(t, b, email)
	token := b.session

	r = b.do(http.MethodPost, "/api/auth/logout", nil)
	expectStatus(t, r, http.StatusNoContent)
	if c := r.sessionCookie(secureCookie); c == nil || c.MaxAge >= 0 {
		t.Fatalf("logout didn't clear the cookie: %+v", c)
	}
	expectSignedOut(t, b)

	// The server forgot the session too: a copy of the old cookie is useless.
	b.session = token
	expectSignedOut(t, b)

	// Logging out again, or without a session, is fine.
	expectStatus(t, a.browser().do(http.MethodPost, "/api/auth/logout", nil), http.StatusNoContent)
}

func TestLoginReplacesASessionTheBrowserAlreadyHad(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	before := b.session

	expectStatus(t, b.login(email, password), http.StatusOK)

	if b.session == before {
		t.Fatal("login kept the old session token")
	}
	old := a.browser()
	old.session = before
	expectSignedOut(t, old)
	expectSignedIn(t, b, email)
}

func TestSessionsLast30DaysWithoutUseAndRenewOnUse(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)

	// Used every 29 days, the session outlives the first 30.
	for range 3 {
		a.clock.Advance(29 * 24 * time.Hour)
		r := b.whoAmI()
		expectStatus(t, r, http.StatusOK)
		if c := r.sessionCookie(secureCookie); c == nil || c.MaxAge != int((30*24*time.Hour).Seconds()) {
			t.Fatalf("renewal didn't refresh the cookie: %+v", c)
		}
	}

	// Within the hour after a renewal, nothing is written again.
	a.clock.Advance(time.Minute)
	if r := b.whoAmI(); r.sessionCookie(secureCookie) != nil {
		t.Fatal("renewed again a minute later")
	}

	// 30 days without use, and it's over.
	a.clock.Advance(30*24*time.Hour + time.Second)
	r := b.whoAmI()
	if r.body["user"] != nil {
		t.Fatalf("an expired session still signs in: %s", r.raw)
	}
	if c := r.sessionCookie(secureCookie); c == nil || c.MaxAge >= 0 {
		t.Fatalf("an expired session should clear the cookie: %+v", c)
	}
}

func TestSessionTokensAreStoredHashed(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)

	var stored []byte
	err := a.pool.QueryRow(t.Context(), `
		SELECT s.token_hash FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE u.email = $1`, email).Scan(&stored)
	if err != nil {
		t.Fatal(err)
	}
	want := sha256.Sum256([]byte(b.session))
	if !bytes.Equal(stored, want[:]) {
		t.Fatal("the stored value isn't the SHA-256 of the cookie's token")
	}
	var plain int
	if err := a.pool.QueryRow(t.Context(),
		`SELECT count(*) FROM sessions WHERE encode(token_hash, 'escape') LIKE '%' || $1 || '%'`,
		b.session).Scan(&plain); err != nil {
		t.Fatal(err)
	}
	if plain != 0 {
		t.Fatal("the token itself is in the database")
	}

	var hash string
	if err := a.pool.QueryRow(t.Context(),
		`SELECT password_hash FROM users WHERE email = $1`, email).Scan(&hash); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "$argon2id$v=19$m=19456,t=2,p=1$") || strings.Contains(hash, password) {
		t.Fatalf("password_hash = %q, want an argon2id hash", hash)
	}
}

func TestRequestsFromAnotherOriginAreRefused(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email})
	b := a.browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)

	cases := []struct {
		name    string
		headers map[string]string
	}{
		{"another site, says Sec-Fetch-Site", map[string]string{"Sec-Fetch-Site": "cross-site"}},
		{"a sibling subdomain, says Sec-Fetch-Site", map[string]string{"Sec-Fetch-Site": "same-site"}},
		{"another site, says Origin (older browsers)", map[string]string{"Origin": "https://evil.example"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			attacker := a.browser()
			attacker.session = b.session // the victim's cookie, riding along
			attacker.headers = tc.headers

			for _, path := range []string{"/api/auth/logout", "/api/auth/login", "/api/auth/signup"} {
				r := attacker.do(http.MethodPost, path, map[string]string{"email": email, "password": password})
				expectStatus(t, r, http.StatusForbidden)
				if r.str("code") != "cross_origin" {
					t.Fatalf("%s: code = %q", path, r.str("code"))
				}
			}
			// The forged logout did nothing.
			expectSignedIn(t, b, email)
		})
	}

	t.Run("reading is still allowed, and changes nothing", func(t *testing.T) {
		reader := a.browser()
		reader.session = b.session
		reader.headers = map[string]string{"Sec-Fetch-Site": "cross-site"}
		expectStatus(t, reader.whoAmI(), http.StatusOK)
	})

	t.Run("the trusted dev origin is allowed", func(t *testing.T) {
		dev := a.browser()
		dev.headers = map[string]string{"Origin": devOrigin, "Sec-Fetch-Site": "same-site"}
		expectStatus(t, dev.login(email, password), http.StatusOK)
	})
}

func TestTheCookieIsNotSecureOnlyWhenTurnedOff(t *testing.T) {
	email := newEmail()
	a := newAPI(t, []string{email}, options{insecureCookie: true})

	r := a.browser().signup(email, password)

	expectStatus(t, r, http.StatusOK)
	c := r.sessionCookie(insecureCookie)
	if c == nil || c.Secure || !c.HttpOnly || c.SameSite != http.SameSiteLaxMode {
		t.Fatalf("cookie: %+v (all: %v)", c, r.cookies)
	}
}

func TestAPIAnswersAreNeverCached(t *testing.T) {
	a := newAPI(t, nil)
	req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, a.srv.URL+"/api/auth/session", nil)
	if err != nil {
		t.Fatal(err)
	}
	res, err := a.srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if cc := res.Header.Get("Cache-Control"); !strings.Contains(cc, "no-store") {
		t.Fatalf("Cache-Control = %q", cc)
	}
}
