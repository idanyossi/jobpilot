package server_test

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// These tests drive the Job postings API as its pages do, against a real
// Postgres (see auth_test.go for the helpers). All postings are made up.

type postingDraft = map[string]string

const adText = "Kettleby Freight is hiring.\n\nYou will:\n- Build billing services in Go.\n- Run them on Kubernetes.\n\n<script>alert(1)</script> & <b>bold</b>"

func validPosting() postingDraft {
	return postingDraft{"company": "Kettleby Freight", "title": "Senior Backend Engineer",
		"url": "https://kettleby.example/jobs/42", "text": adText}
}

func (b *browser) addPosting(d postingDraft) response {
	return b.do(http.MethodPost, "/api/postings", d)
}

func posting(r response) map[string]any {
	p, _ := r.body["posting"].(map[string]any)
	return p
}

func postingPath(p map[string]any) string {
	return fmt.Sprintf("/api/postings/%d", int64(p["id"].(float64)))
}

func TestAPostingIsAddedListedOpenedCorrectedAndDeleted(t *testing.T) {
	b := signedIn(t)

	empty := b.do(http.MethodGet, "/api/postings", nil)
	expectStatus(t, empty, http.StatusOK)
	if list, ok := empty.body["postings"].([]any); !ok || len(list) != 0 {
		t.Fatalf("postings = %#v, want an empty list", empty.body["postings"])
	}

	created := b.addPosting(validPosting())
	expectStatus(t, created, http.StatusCreated)
	p := posting(created)
	// The text is kept as typed, line breaks and markup included: it is
	// only ever shown as text.
	if p["text"] != adText || p["company"] != "Kettleby Freight" || p["url"] != "https://kettleby.example/jobs/42" {
		t.Fatalf("posting = %v", p)
	}
	if loc := created.header.Get("Location"); loc != postingPath(p) {
		t.Fatalf("Location = %q", loc)
	}

	second := posting(b.addPosting(postingDraft{"company": "Pantry Planner", "title": "Frontend Developer", "text": "React."}))
	if second["url"] != "" {
		t.Fatalf("a posting with no link has url %q", second["url"])
	}

	list := b.do(http.MethodGet, "/api/postings", nil).body["postings"].([]any)
	if len(list) != 2 || list[0].(map[string]any)["company"] != "Pantry Planner" {
		t.Fatalf("list = %v, want newest first", list)
	}
	if _, has := list[0].(map[string]any)["text"]; has {
		t.Fatal("the list carries the text of every posting")
	}

	opened := b.do(http.MethodGet, postingPath(p), nil)
	expectStatus(t, opened, http.StatusOK)
	if posting(opened)["text"] != adText {
		t.Fatalf("opened = %v", posting(opened))
	}

	fixed := b.do(http.MethodPut, postingPath(p), postingDraft{"company": "  Kettleby   Freight Ltd ", "title": "Staff Engineer", "url": "", "text": "Corrected."})
	expectStatus(t, fixed, http.StatusOK)
	q := posting(fixed)
	if q["id"] != p["id"] || q["createdAt"] != p["createdAt"] || q["company"] != "Kettleby Freight Ltd" ||
		q["url"] != "" || q["text"] != "Corrected." || q["updatedAt"] == p["updatedAt"] {
		t.Fatalf("corrected = %v (was %v)", q, p)
	}

	expectStatus(t, b.do(http.MethodDelete, postingPath(p), nil), http.StatusNoContent)
	expectStatus(t, b.do(http.MethodGet, postingPath(p), nil), http.StatusNotFound)
	expectStatus(t, b.do(http.MethodDelete, postingPath(p), nil), http.StatusNotFound)
}

func TestAPostingIsRefusedWithAMessageForTheFieldToFix(t *testing.T) {
	b := signedIn(t)
	with := func(key, value string) postingDraft {
		d := validPosting()
		d[key] = value
		return d
	}
	cases := []struct {
		name   string
		draft  postingDraft
		status int
		code   string
	}{
		{"no company", with("company", "  "), 400, "company_missing"},
		{"long company", with("company", strings.Repeat("c", 201)), 400, "company_too_long"},
		{"no title", with("title", ""), 400, "title_missing"},
		{"long title", with("title", strings.Repeat("é", 201)), 400, "title_too_long"},
		{"javascript link", with("url", "javascript:alert(1)"), 400, "url_invalid"},
		{"data link", with("url", "data:text/html,<b>x</b>"), 400, "url_invalid"},
		{"file link", with("url", "file:///etc/passwd"), 400, "url_invalid"},
		{"ftp link", with("url", "ftp://kettleby.example/job"), 400, "url_invalid"},
		{"link with no scheme", with("url", "kettleby.example/jobs"), 400, "url_invalid"},
		{"link with no host", with("url", "https://"), 400, "url_invalid"},
		{"link with spaces", with("url", "https://kettleby.example/a b"), 400, "url_invalid"},
		{"link with a password", with("url", "https://user:secret@kettleby.example/"), 400, "url_invalid"},
		{"long link", with("url", "https://kettleby.example/"+strings.Repeat("a", 2000)), 400, "url_too_long"},
		{"no text", with("text", " \n "), 400, "text_missing"},
		{"binary text", with("text", "a\x00b"), 400, "not_text"},
		{"large text", with("text", strings.Repeat("x", 100_001)), 413, "text_too_large"},
		{"huge text", with("text", strings.Repeat("x", 400_000)), 413, "text_too_large"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := b.addPosting(tc.draft)
			expectStatus(t, r, tc.status)
			if r.str("code") != tc.code || r.str("error") == "" {
				t.Fatalf("answer = %s, want code %s", r.raw, tc.code)
			}
		})
	}
	expectStatus(t, b.do(http.MethodPost, "/api/postings", map[string]any{"company": 1}), http.StatusBadRequest)
	expectStatus(t, b.do(http.MethodPost, "/api/postings", map[string]any{"company": "x", "extra": 1}), http.StatusBadRequest)

	// A refused correction leaves the posting as it was.
	p := posting(b.addPosting(validPosting()))
	expectStatus(t, b.do(http.MethodPut, postingPath(p), with("url", "javascript:x")), http.StatusBadRequest)
	if got := posting(b.do(http.MethodGet, postingPath(p), nil)); got["url"] != p["url"] {
		t.Fatalf("a refused correction changed the posting: %v", got)
	}
}

func TestHTTPAndHTTPSLinksAreAccepted(t *testing.T) {
	b := signedIn(t)
	for _, link := range []string{"http://kettleby.example/jobs?id=4#apply", "HTTPS://Kettleby.example:8443/a/b"} {
		d := validPosting()
		d["url"] = link
		r := b.addPosting(d)
		expectStatus(t, r, http.StatusCreated)
		if posting(r)["url"] != link {
			t.Fatalf("url = %q, want %q", posting(r)["url"], link)
		}
	}
}

func TestAnotherUsersPostingIsNotFound(t *testing.T) {
	mine, theirs := newEmail(), newEmail()
	a := newAPI(t, []string{mine, theirs})
	me, them := a.browser(), a.browser()
	expectStatus(t, me.signup(mine, password), http.StatusOK)
	expectStatus(t, them.signup(theirs, password), http.StatusOK)
	p := posting(them.addPosting(validPosting()))

	expectStatus(t, me.do(http.MethodGet, postingPath(p), nil), http.StatusNotFound)
	expectStatus(t, me.do(http.MethodPut, postingPath(p), validPosting()), http.StatusNotFound)
	expectStatus(t, me.do(http.MethodDelete, postingPath(p), nil), http.StatusNotFound)
	for _, id := range []string{"0", "-1", "abc", "99999999999999999999"} {
		expectStatus(t, me.do(http.MethodGet, "/api/postings/"+id, nil), http.StatusNotFound)
	}
	if list := me.do(http.MethodGet, "/api/postings", nil).body["postings"].([]any); len(list) != 0 {
		t.Fatalf("my list holds %d postings of theirs", len(list))
	}
	// Theirs is untouched.
	expectStatus(t, them.do(http.MethodGet, postingPath(p), nil), http.StatusOK)
}

func TestPostingsNeedASignedInUser(t *testing.T) {
	b := newAPI(t, nil).browser()
	expectStatus(t, b.do(http.MethodGet, "/api/postings", nil), http.StatusUnauthorized)
	expectStatus(t, b.addPosting(validPosting()), http.StatusUnauthorized)
}

func TestDeletingAPostingDeletesItsApplication(t *testing.T) {
	b := signedIn(t)
	p := posting(b.addPosting(validPosting()))
	var applications int
	ctx := t.Context()
	if _, err := b.api.pool.Exec(ctx, `INSERT INTO applications (user_id, job_posting_id)
		SELECT user_id, id FROM job_postings WHERE id = $1`, int64(p["id"].(float64))); err != nil {
		t.Fatal(err)
	}
	expectStatus(t, b.do(http.MethodDelete, postingPath(p), nil), http.StatusNoContent)
	if err := b.api.pool.QueryRow(ctx, `SELECT count(*) FROM applications WHERE job_posting_id = $1`,
		int64(p["id"].(float64))).Scan(&applications); err != nil || applications != 0 {
		t.Fatalf("applications = %d, %v", applications, err)
	}
}
