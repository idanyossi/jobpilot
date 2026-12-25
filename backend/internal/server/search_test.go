package server_test

import (
	"context"
	"errors"
	"fmt"
	"hash/fnv"
	"math"
	"net/http"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/idanyossi/jobpilot/backend/internal/rag"
	"github.com/idanyossi/jobpilot/backend/internal/testdb"
)

// These tests search through the API. The embedder's vectors are chosen, so
// each test decides how similar every line is to the query.

const query = "led a team"

// meanings is an embedder for which the query is as similar to each text as
// the map says, and unrelated to the rest. A text is looked up with its
// heading ("Skills\nGo"), then without it.
func meanings(similarity map[string]float64) *embedder {
	return &embedder{model: "meanings", answer: func(texts []string) [][]float32 {
		vectors := make([][]float32, len(texts))
		for i, text := range texts {
			s, ok := similarity[text]
			if !ok {
				s = similarity[text[strings.LastIndex(text, "\n")+1:]]
			}
			if text == query {
				s = 1
			}
			// The rest of its length points in a direction of the text's own.
			h := fnv.New32a()
			_, _ = h.Write([]byte(text))
			v := make([]float32, rag.EmbeddingDim)
			v[0] = float32(s)
			v[1+int(h.Sum32()%(rag.EmbeddingDim-1))] = float32(math.Sqrt(1 - s*s))
			vectors[i] = v
		}
		return vectors
	}}
}

// searching returns n browsers of one server, each signed in as a new user,
// with an empty queue.
func searching(t *testing.T, n int, o options) []*browser {
	t.Helper()
	emails := make([]string, n)
	for i := range emails {
		emails[i] = newEmail()
	}
	a := newAPI(t, emails, o)
	a.drain(a.worker(rag.FakeEmbedder{}, 0))
	out := make([]*browser, n)
	for i, email := range emails {
		out[i] = a.browser()
		expectStatus(t, out[i].signup(email, password), http.StatusOK)
	}
	return out
}

func (b *browser) add(title, text string) {
	b.api.t.Helper()
	expectStatus(b.api.t, b.addDocument(title, "resume", text), http.StatusCreated)
}

type found struct {
	Section, Text, Document string
	Similarity              float64
	AlsoIn                  []string
}

func (b *browser) search(q string) response {
	return b.do(http.MethodPost, "/api/experience/search", map[string]string{"query": q})
}

func (b *browser) results(q string) []found {
	t := b.api.t
	t.Helper()
	r := b.search(q)
	expectStatus(t, r, http.StatusOK)
	raw, ok := r.body["results"].([]any)
	if !ok {
		t.Fatalf("no results in %s", r.raw)
	}
	title := func(v any) string { return v.(map[string]any)["title"].(string) }
	out := make([]found, len(raw))
	for i, item := range raw {
		m := item.(map[string]any)
		out[i] = found{Section: m["section"].(string), Text: m["text"].(string),
			Document: title(m["document"]), Similarity: m["similarity"].(float64)}
		for _, d := range m["alsoIn"].([]any) {
			out[i].AlsoIn = append(out[i].AlsoIn, title(d))
		}
	}
	return out
}

func texts(results []found) []string {
	out := make([]string, len(results))
	for i, r := range results {
		out[i] = r.Text
	}
	return out
}

func expectTexts(t *testing.T, results []found, want ...string) {
	t.Helper()
	if got := texts(results); !slices.Equal(got, want) {
		t.Fatalf("found %q, want %q", got, want)
	}
}

func TestSearchRanksLinesBySimilarity(t *testing.T) {
	e := meanings(map[string]float64{
		"Led a team of 4 engineers through the move to six Go services.":     0.9,
		"Cut checkout API latency from 900 ms to 180 ms with query indexes.": 0.3,
		"Go, PostgreSQL, Kafka": -0.2,
	})
	b := searching(t, 1, options{searchWith: e})[0]
	b.add("Resume", resume)

	// A line that isn't embedded yet has no vector to compare.
	if got := b.results(query); len(got) != 0 {
		t.Fatalf("found %+v before anything was embedded", got)
	}
	b.api.drain(b.api.worker(e, 0))

	got := b.results("  " + query + "\n")

	expectTexts(t, got,
		"Led a team of 4 engineers through the move to six Go services.",
		"Cut checkout API latency from 900 ms to 180 ms with query indexes.",
		"Go, PostgreSQL, Kafka")
	for i, want := range []float64{0.9, 0.3, -0.2} {
		if math.Abs(got[i].Similarity-want) > 1e-4 {
			t.Errorf("result %d: similarity = %v, want %v", i, got[i].Similarity, want)
		}
	}
	if got[0].Section != kettleby || got[0].Document != "Resume" || len(got[0].AlsoIn) != 0 {
		t.Errorf("first = %+v", got[0])
	}
}

func TestSearchNeverReturnsAnotherUsersLines(t *testing.T) {
	e := meanings(map[string]float64{"Mine.": 0.1, "Theirs.": 0.99, "Shared.": 0.5})
	users := searching(t, 3, options{searchWith: e})
	users[0].add("Resume", "- Mine.\n- Shared.")
	users[1].add("Their resume", "- Theirs.\n- Shared.")
	users[0].api.drain(users[0].api.worker(e, 0))

	mine := users[0].results(query)

	expectTexts(t, mine, "Shared.", "Mine.")
	// The same line in someone else's document isn't an "also in" either.
	if len(mine[0].AlsoIn) != 0 {
		t.Errorf("also in %q", mine[0].AlsoIn)
	}
	if got := users[2].results(query); len(got) != 0 {
		t.Errorf("a user with no lines found %+v", got)
	}
	expectStatus(t, users[0].api.browser().search(query), http.StatusUnauthorized)
}

func TestSearchIgnoresVectorsOfAnotherModel(t *testing.T) {
	e := meanings(map[string]float64{"Old.": 0.9, "New.": 0.2})
	b := searching(t, 1, options{searchWith: e})[0]
	b.add("Old", "- Old.")
	old := meanings(map[string]float64{"Old.": 0.9})
	old.model = "older-model"
	b.api.drain(b.api.worker(old, 0))
	b.add("New", "- New.")
	b.api.drain(b.api.worker(e, 0))

	expectTexts(t, b.results(query), "New.")
}

func TestSearchShowsIdenticalLinesOnce(t *testing.T) {
	e := meanings(map[string]float64{
		"Acme\nLed a team of 4.":  0.9,
		"Other\nled a TEAM of 4.": 0.4, // another heading, so another vector
		"Led a team of four.":     0.7,
	})
	b := searching(t, 1, options{searchWith: e})[0]
	// The best copy is in the first; the third has it twice.
	b.add("Backend", "## Acme\n\n- Led a team of 4.")
	b.add("Reworded", "- Led a team of four.")
	b.add("Platform", "## Other\n\n- led  a TEAM of 4.\n- LED A TEAM OF 4.")
	b.api.drain(b.api.worker(e, 0))

	got := b.results(query)

	expectTexts(t, got, "Led a team of 4.", "Led a team of four.")
	if got[0].Document != "Backend" || got[0].Section != "Acme" || !slices.Equal(got[0].AlsoIn, []string{"Platform"}) {
		t.Errorf("first = %+v, want it in Backend, also in Platform once", got[0])
	}
	if got[1].Document != "Reworded" || len(got[1].AlsoIn) != 0 {
		t.Errorf("second = %+v, want a result of its own", got[1])
	}
}

// Someone with a resume for every application has the same best lines in all
// of them. The copies must not crowd the other lines out of the results.
func TestCopiesDoNotShrinkTheResults(t *testing.T) {
	similarity := map[string]float64{}
	var others []string
	for i := range 11 {
		text := fmt.Sprintf("Other line %d.", i)
		similarity[text] = 0.5 - float64(i)/100
		others = append(others, text)
	}
	similarity["Led a team."] = 0.9
	similarity["Ran a team."] = 0.8
	e := meanings(similarity)
	b := searching(t, 1, options{searchWith: e})[0]
	const resumes = 45
	for i := range resumes {
		b.add(fmt.Sprintf("Resume %d", i), "- Led a team.\n- Ran a team.")
	}
	b.add("Everything else", "- "+strings.Join(others, "\n- "))
	b.api.drain(b.api.worker(e, 0))

	got := b.results(query)

	// Ten results: the two repeated lines, then the best eight others.
	expectTexts(t, got, append([]string{"Led a team.", "Ran a team."}, others[:8]...)...)
	// Of equal copies, the newest document's is shown.
	if got[0].Document != fmt.Sprintf("Resume %d", resumes-1) || len(got[0].AlsoIn) != resumes-1 {
		t.Errorf("first is in %q, also in %d others", got[0].Document, len(got[0].AlsoIn))
	}
}

// The HNSW index picks the nearest lines of all users before Postgres drops
// other people's. Here every one of the first few hundred is someone else's.
func TestAUserWithFewLinesAmongManyStillFindsThemAll(t *testing.T) {
	for _, tc := range []struct {
		name string
		pool func(t *testing.T) *pgxpool.Pool
	}{
		{"with the plan Postgres chooses", sharedPool},
		{"when Postgres uses the HNSW index", indexPool},
	} {
		t.Run(tc.name, func(t *testing.T) {
			similarity := map[string]float64{}
			var mine []string
			for i := range 8 {
				text := fmt.Sprintf("Mine %d.", i)
				similarity[text] = 0.5 - float64(i)/20
				mine = append(mine, text)
			}
			const crowd = 400
			for i := range crowd {
				similarity[fmt.Sprintf("Crowd shipped feature number %d.", i)] = 0.95 + float64(i)/crowd/25
			}
			e := meanings(similarity)
			users := searching(t, 2, options{searchWith: e, pool: tc.pool(t)})
			users[0].add("Crowd", bullets("Crowd", crowd))
			users[1].add("Resume", "- "+strings.Join(mine, "\n- "))
			users[0].api.drain(users[0].api.worker(e, 0))

			expectTexts(t, users[1].results(query), mine...)
			if got := users[0].results(query); len(got) != 10 {
				t.Errorf("the user with many lines found %d, want 10", len(got))
			}
		})
	}
}

// indexPool is a pool on which Postgres avoids sorting and bitmap scans, so
// that the HNSW index is what it has left to rank lines with.
func indexPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	sharedPool(t) // migrates
	cfg, err := pgxpool.ParseConfig(testdb.URL(t))
	if err != nil {
		t.Fatal(err)
	}
	for _, method := range []string{"enable_sort", "enable_bitmapscan", "enable_seqscan"} {
		cfg.ConnConfig.RuntimeParams[method] = "off"
	}
	p, err := pgxpool.NewWithConfig(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.Close)
	return p
}

func TestAFailingEmbedderGivesTheSearchItsReason(t *testing.T) {
	const reason = "The local model isn’t running. Start it, then try again."
	for _, tc := range []struct {
		name     string
		embedder *embedder
		want     string
	}{
		{"with a reason for the user", &embedder{before: func(context.Context) error {
			return fmt.Errorf("embed: %w", &rag.Failure{Reason: reason, Err: errors.New("dial tcp 10.0.0.7:11434")})
		}}, reason},
		{"with an internal error", &embedder{before: func(context.Context) error {
			return errors.New("dial tcp 10.0.0.7:11434: refused")
		}}, "The model that processes your lines didn’t answer as expected."},
		{"with a vector that has no direction", &embedder{answer: func([]string) [][]float32 {
			return [][]float32{make([]float32, rag.EmbeddingDim)}
		}}, "didn’t answer as expected"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			b := searching(t, 1, options{searchWith: tc.embedder})[0]

			r := b.search(query)

			expectStatus(t, r, http.StatusServiceUnavailable)
			if r.str("code") != "embedder_failed" || !strings.Contains(r.str("error"), tc.want) ||
				strings.Contains(r.raw, "10.0.0.7") {
				t.Errorf("answer = %s, want %q and no internals", r.raw, tc.want)
			}
		})
	}
}

func TestSearchChecksTheQuery(t *testing.T) {
	e := &embedder{}
	b := searching(t, 1, options{searchWith: e})[0]
	for _, tc := range []struct {
		name string
		body any
		code string
	}{
		{"nothing", map[string]string{"query": " \n "}, "query_missing"},
		{"too long", map[string]string{"query": strings.Repeat("é", 501)}, "query_too_long"},
		{"far too long", map[string]string{"query": strings.Repeat("a", 100_000)}, "query_too_long"},
		{"not a query", []string{"led a team"}, "bad_request"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := b.do(http.MethodPost, "/api/experience/search", tc.body)
			expectStatus(t, r, http.StatusBadRequest)
			if r.str("code") != tc.code || r.str("error") == "" {
				t.Errorf("answer = %s, want code %s", r.raw, tc.code)
			}
		})
	}
	if len(e.seen()) != 0 {
		t.Errorf("a refused query was embedded: %q", e.seen())
	}
	expectStatus(t, b.search(strings.Repeat("é", 500)), http.StatusOK)
}
