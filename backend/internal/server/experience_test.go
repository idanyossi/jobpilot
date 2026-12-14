package server_test

import (
	"bytes"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

// These tests drive the Experience API as the Experience page does, against
// a real Postgres (see auth_test.go for the helpers).

// A made-up resume.
const resume = `# Noa Peretz

## Kettleby Freight — Senior Backend Engineer, 2023–present

- Cut checkout API latency from 900 ms to 180 ms with query indexes.
- Led a team of 4 engineers through the move to six Go services.

## Skills

Go, PostgreSQL, Kafka
`

const kettleby = "Kettleby Freight — Senior Backend Engineer, 2023–present"

// signedIn returns a browser signed in as a new user.
func signedIn(t *testing.T) *browser {
	t.Helper()
	email := newEmail()
	b := newAPI(t, []string{email}).browser()
	expectStatus(t, b.signup(email, password), http.StatusOK)
	return b
}

func (b *browser) addDocument(title, kind, text string) response {
	return b.do(http.MethodPost, "/api/experience/documents",
		map[string]string{"title": title, "kind": kind, "text": text})
}

// doc is the "document" object of a response.
func doc(r response) map[string]any {
	d, _ := r.body["document"].(map[string]any)
	return d
}

type line struct {
	ID      float64
	Section string
	Text    string
	Status  string
}

// lines are the document's lines, in the order the API gives them.
func lines(t *testing.T, d map[string]any) []line {
	t.Helper()
	raw, _ := d["lines"].([]any)
	out := make([]line, len(raw))
	for i, item := range raw {
		l, _ := item.(map[string]any)
		out[i] = line{ID: l["id"].(float64), Section: l["section"].(string), Text: l["text"].(string),
			Status: l["status"].(string)}
		if got := l["position"].(float64); got != float64(i) {
			t.Errorf("line %d has position %v", i, got)
		}
	}
	return out
}

func path(d map[string]any) string {
	return fmt.Sprintf("/api/experience/documents/%v", d["id"])
}

func TestAddingADocumentSplitsItIntoLinesWaitingToBeProcessed(t *testing.T) {
	b := signedIn(t)

	r := b.addDocument("  Resume,   backend roles ", "resume", resume)

	expectStatus(t, r, http.StatusCreated)
	d := doc(r)
	if d["title"] != "Resume, backend roles" || d["kind"] != "resume" || d["text"] != resume {
		t.Fatalf("document = %s", r.raw)
	}
	got := lines(t, d)
	want := []line{
		{Section: kettleby, Text: "Cut checkout API latency from 900 ms to 180 ms with query indexes."},
		{Section: kettleby, Text: "Led a team of 4 engineers through the move to six Go services."},
		{Section: "Skills", Text: "Go, PostgreSQL, Kafka"},
	}
	if len(got) != len(want) {
		t.Fatalf("got %d lines, want %d: %+v", len(got), len(want), got)
	}
	for i := range want {
		if got[i].Section != want[i].Section || got[i].Text != want[i].Text || got[i].Status != "pending" {
			t.Errorf("line %d = %+v, want %+v, pending", i, got[i], want[i])
		}
	}
	if d["lineCount"] != 3.0 {
		t.Errorf("lineCount = %v, want 3", d["lineCount"])
	}
	if status, _ := d["lineStatus"].(map[string]any); status["pending"] != 3.0 {
		t.Errorf("lineStatus = %v, want 3 pending", status)
	}

	// The same lines, with the same IDs, every time it is read.
	again := b.do(http.MethodGet, path(d), nil)
	expectStatus(t, again, http.StatusOK)
	for i, l := range lines(t, doc(again)) {
		if l != got[i] {
			t.Errorf("line %d changed between reads: %+v, then %+v", i, got[i], l)
		}
	}
}

func TestDocumentsAreListedNewestFirst(t *testing.T) {
	b := signedIn(t)
	expectStatus(t, b.do(http.MethodGet, "/api/experience/documents", nil), http.StatusOK)

	empty := b.do(http.MethodGet, "/api/experience/documents", nil)
	if docs, ok := empty.body["documents"].([]any); !ok || len(docs) != 0 {
		t.Fatalf("a new user's list = %s, want an empty list", empty.raw)
	}

	expectStatus(t, b.addDocument("Resume", "resume", resume), http.StatusCreated)
	expectStatus(t, b.addDocument("Pantry Planner", "project", "Built a meal planner in Go."), http.StatusCreated)

	r := b.do(http.MethodGet, "/api/experience/documents", nil)
	expectStatus(t, r, http.StatusOK)
	docs, _ := r.body["documents"].([]any)
	if len(docs) != 2 {
		t.Fatalf("want 2 documents, got %s", r.raw)
	}
	first, _ := docs[0].(map[string]any)
	second, _ := docs[1].(map[string]any)
	if first["title"] != "Pantry Planner" || first["kind"] != "project" || first["lineCount"] != 1.0 {
		t.Errorf("first = %v", first)
	}
	if second["title"] != "Resume" || second["lineCount"] != 3.0 {
		t.Errorf("second = %v", second)
	}
	if _, hasText := first["text"]; hasText {
		t.Error("the list should not carry each document's text")
	}
	if _, err := time.Parse(time.RFC3339, first["createdAt"].(string)); err != nil {
		t.Errorf("createdAt: %v", err)
	}
}

func TestReplacingADocumentReplacesItsLines(t *testing.T) {
	b := signedIn(t)
	added := doc(b.addDocument("Resume", "resume", resume))
	old := lines(t, added)

	r := b.do(http.MethodPut, path(added), map[string]string{
		"title": "Resume, 2027", "kind": "resume",
		"text": "## Skills\n\n- Go and PostgreSQL\n- Kubernetes",
	})

	expectStatus(t, r, http.StatusOK)
	d := doc(r)
	if d["id"] != added["id"] || d["createdAt"] != added["createdAt"] || d["title"] != "Resume, 2027" {
		t.Fatalf("replaced = %s", r.raw)
	}
	if d["updatedAt"] == added["updatedAt"] {
		t.Error("updatedAt didn't move")
	}
	got := lines(t, d)
	if len(got) != 2 || got[0].Text != "Go and PostgreSQL" || got[1].Text != "Kubernetes" {
		t.Fatalf("lines = %+v", got)
	}
	// The old lines are gone: no new line reuses an old ID.
	for _, n := range got {
		for _, o := range old {
			if n.ID == o.ID {
				t.Errorf("line %v survived the replace", o.ID)
			}
		}
	}
	// A replace that fails changes nothing.
	expectStatus(t, b.do(http.MethodPut, path(added), map[string]string{"title": "", "kind": "resume", "text": "x"}),
		http.StatusBadRequest)
	if title := doc(b.do(http.MethodGet, path(added), nil))["title"]; title != "Resume, 2027" {
		t.Errorf("title after a failed replace = %v", title)
	}
}

func TestDeletingADocument(t *testing.T) {
	b := signedIn(t)
	d := doc(b.addDocument("Resume", "resume", resume))

	r := b.do(http.MethodDelete, path(d), nil)

	expectStatus(t, r, http.StatusNoContent)
	expectStatus(t, b.do(http.MethodGet, path(d), nil), http.StatusNotFound)
	expectStatus(t, b.do(http.MethodDelete, path(d), nil), http.StatusNotFound)
	list := b.do(http.MethodGet, "/api/experience/documents", nil)
	if docs, _ := list.body["documents"].([]any); len(docs) != 0 {
		t.Fatalf("list after delete = %s", list.raw)
	}
}

func TestAnotherUsersDocumentIsNotFound(t *testing.T) {
	owner, other := newEmail(), newEmail()
	a := newAPI(t, []string{owner, other})
	ownerB, otherB := a.browser(), a.browser()
	expectStatus(t, ownerB.signup(owner, password), http.StatusOK)
	expectStatus(t, otherB.signup(other, password), http.StatusOK)
	d := doc(ownerB.addDocument("Resume", "resume", resume))

	for _, tc := range []struct {
		method string
		body   any
	}{
		{http.MethodGet, nil},
		{http.MethodPut, map[string]string{"title": "Mine now", "kind": "resume", "text": "Taken."}},
		{http.MethodDelete, nil},
	} {
		r := otherB.do(tc.method, path(d), tc.body)
		// The same answer as for a document that doesn't exist, so nobody
		// can learn which IDs are taken.
		expectStatus(t, r, http.StatusNotFound)
		if r.str("code") != "not_found" {
			t.Errorf("%s: code = %q", tc.method, r.str("code"))
		}
	}
	list := otherB.do(http.MethodGet, "/api/experience/documents", nil)
	if docs, _ := list.body["documents"].([]any); len(docs) != 0 {
		t.Errorf("the other user sees %s", list.raw)
	}
	// The owner's document is untouched.
	mine := ownerB.do(http.MethodGet, path(d), nil)
	expectStatus(t, mine, http.StatusOK)
	if doc(mine)["title"] != "Resume" {
		t.Errorf("owner's document = %s", mine.raw)
	}
}

func TestExperienceNeedsASignedInUser(t *testing.T) {
	b := newAPI(t, nil).browser()
	for _, method := range []string{http.MethodGet, http.MethodPost} {
		r := b.do(method, "/api/experience/documents", nil)
		expectStatus(t, r, http.StatusUnauthorized)
		if r.str("code") != "not_signed_in" {
			t.Errorf("%s: code = %q", method, r.str("code"))
		}
	}
}

func TestAddingADocumentRejectsWhatItCantKeep(t *testing.T) {
	b := signedIn(t)
	cases := []struct {
		name       string
		body       map[string]string
		wantStatus int
		wantCode   string
	}{
		{"no title", map[string]string{"title": "  ", "kind": "resume", "text": resume}, 400, "title_missing"},
		{"long title", map[string]string{"title": strings.Repeat("a", 201), "kind": "resume", "text": resume}, 400, "title_too_long"},
		{"job posting kind", map[string]string{"title": "Ad", "kind": "job_posting", "text": resume}, 400, "kind_invalid"},
		{"no kind", map[string]string{"title": "Resume", "text": resume}, 400, "kind_invalid"},
		{"blank text", map[string]string{"title": "Resume", "kind": "resume", "text": " \n\n "}, 400, "text_missing"},
		{"a PDF", map[string]string{"title": "Resume", "kind": "resume", "text": "%PDF-1.7\n\x00\x01\x02 obj"}, 400, "not_text"},
		{"nothing but rules", map[string]string{"title": "Resume", "kind": "resume", "text": "---\n***"}, 400, "no_lines"},
		{"over 100 KB", map[string]string{"title": "Resume", "kind": "resume", "text": strings.Repeat("Go. ", 25_001)}, 413, "text_too_large"},
		{"an unknown field", map[string]string{"title": "Resume", "kind": "resume", "text": resume, "owner": "1"}, 400, "bad_request"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := b.do(http.MethodPost, "/api/experience/documents", tc.body)
			expectStatus(t, r, tc.wantStatus)
			if r.str("code") != tc.wantCode || r.str("error") == "" {
				t.Errorf("body = %s, want code %q and a message", r.raw, tc.wantCode)
			}
		})
	}

	// Exactly 100 KB is allowed.
	expectStatus(t, b.addDocument("Long", "project", strings.Repeat("Go. ", 25_000)), http.StatusCreated)
	// None of the refused ones were stored.
	list := b.do(http.MethodGet, "/api/experience/documents", nil)
	if docs, _ := list.body["documents"].([]any); len(docs) != 1 {
		t.Errorf("want only the 100 KB document, got %s", list.raw)
	}
}

func TestAFarTooLargeBodyIsRefusedBeforeItIsRead(t *testing.T) {
	b := signedIn(t)
	huge := `{"title":"x","kind":"resume","text":"` + strings.Repeat("a", 400_000) + `"}`
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost,
		b.api.srv.URL+"/api/experience/documents", bytes.NewReader([]byte(huge)))
	if err != nil {
		t.Fatal(err)
	}
	// #nosec G124 -- a request cookie: only name and value are sent
	req.AddCookie(&http.Cookie{Name: b.api.cookie, Value: b.session})
	res, err := b.api.srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = res.Body.Close() }()
	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusRequestEntityTooLarge || !strings.Contains(string(body), "text_too_large") {
		t.Fatalf("status %d, body %s", res.StatusCode, body)
	}
}

func TestADocumentIDThatIsntANumberIsNotFound(t *testing.T) {
	b := signedIn(t)
	for _, id := range []string{"abc", "0", "-1", "99999999999999999999"} {
		r := b.do(http.MethodGet, "/api/experience/documents/"+id, nil)
		expectStatus(t, r, http.StatusNotFound)
	}
}
