package experience

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

const (
	// MaxQueryRunes caps a search, in characters: a few sentences.
	MaxQueryRunes = 500
	// SearchLimit is how many results a search returns at most.
	SearchLimit = 10

	// searchTimeout bounds embedding one query. Someone is waiting for it,
	// and the server gives up on a request after 30 seconds. A local model
	// that has to be loaded first usually takes 2 to 7.
	searchTimeout = 20 * time.Second
)

// Errors the server maps to responses, besides *rag.Failure.
var (
	ErrQueryMissing = errors.New("experience: search query missing")
	ErrQueryTooLong = errors.New("experience: search query too long")
)

// Result is one Experience line found by a search, or several with the same
// text shown as one: the nearest, and the other documents that have it too.
type Result struct {
	ID      int64 // the line's
	Section string
	Text    string
	// Cosine similarity to the query: 1 is the same direction, 0 unrelated.
	Similarity float64
	Document   DocumentRef
	AlsoIn     []DocumentRef
}

// DocumentRef names a document.
type DocumentRef struct {
	ID    int64
	Title string
}

// Searcher finds a user's Experience lines by meaning. Its embedder must be
// the one the Worker uses: a query is only compared with vectors its own model
// made (ADR-0003).
type Searcher struct {
	store    *Store
	embedder rag.Embedder
}

// NewSearcher builds a Searcher.
func NewSearcher(store *Store, embedder rag.Embedder) *Searcher {
	return &Searcher{store: store, embedder: embedder}
}

// Search returns the user's lines nearest to the query, nearest first, at
// most SearchLimit of them. There is no lowest similarity: with the default
// model, any cut-off that hid unrelated lines also hid right ones (ADR-0003).
//
// A failing embedder's error is always a
// *rag.Failure, whose Reason is for the user.
func (s *Searcher) Search(ctx context.Context, userID int64, query string) ([]Result, error) {
	query = strings.TrimSpace(query)
	switch {
	case query == "":
		return nil, ErrQueryMissing
	case utf8.RuneCountInString(query) > MaxQueryRunes:
		return nil, ErrQueryTooLong
	}
	vector, err := s.embed(ctx, userID, query)
	if ctx.Err() != nil {
		return nil, ctx.Err() // the user left; not the embedder's failure
	}
	if err != nil {
		return nil, &rag.Failure{Reason: reasonFor(err), Err: err}
	}
	return s.store.nearest(ctx, userID, s.embedder.Model(), vector, SearchLimit)
}

// SearchAll searches for each query and returns their results in order, at most
// limit for each. It is for background work: all queries go to the embedder in
// one call, which may take as long as embedding a batch of lines may.
//
// As in Search, a failing embedder's error is a *rag.Failure.
func (s *Searcher) SearchAll(ctx context.Context, userID int64, queries []string, limit int) ([][]Result, error) {
	if len(queries) == 0 {
		return nil, nil
	}
	vectors, err := s.embedAll(ctx, userID, queries, embedTimeout)
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if err != nil {
		return nil, &rag.Failure{Reason: reasonFor(err), Err: err}
	}
	out := make([][]Result, len(queries))
	for i, vector := range vectors {
		if out[i], err = s.store.nearest(ctx, userID, s.embedder.Model(), vector, limit); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (s *Searcher) embed(ctx context.Context, userID int64, query string) ([]float32, error) {
	vectors, err := s.embedAll(ctx, userID, []string{query}, searchTimeout)
	if err != nil {
		return nil, err
	}
	return vectors[0], nil
}

func (s *Searcher) embedAll(ctx context.Context, userID int64, queries []string, timeout time.Duration) ([][]float32, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	vectors, err := s.embedder.Embed(ctx, userID, rag.Query, queries)
	if err != nil {
		return nil, err
	}
	return vectors, rag.CheckVectors(vectors, len(queries))
}

// Two ways to pick the lines a search ranks. In both, $1 is the user, $2 the
// model and $3 the query's vector; <=> is pgvector's cosine distance.
const (
	// nearestLines takes the $5 nearest. The HNSW index can serve it, and
	// Postgres uses that when the user owns a large share of all lines. For
	// anyone else it reads just their lines through the index on user_id and
	// sorts them, which is quicker, and exact.
	nearestLines = `
		SELECT text, embedding <=> $3::vector AS distance
		FROM experience_lines
		WHERE user_id = $1 AND embedding_model = $2
		ORDER BY embedding <=> $3::vector
		LIMIT $5`

	// everyLine takes them all. With no ORDER BY and LIMIT, the HNSW index
	// can't serve it, so nothing is missed.
	everyLine = `
		SELECT text, embedding <=> $3::vector AS distance
		FROM experience_lines
		WHERE user_id = $1 AND embedding_model = $2`

	// sameText is what lines with the same text share, however they are
	// cased and spaced.
	sameText = `lower(btrim(regexp_replace(text, '\s+', ' ', 'g')))`
)

// searchQuery picks lines with one of the two queries above, keeps the $4
// nearest different texts, then returns every copy of those texts: a copy
// under another heading has another vector, so it may not be among the
// nearest itself. The nearest copies come first; of equal ones, the newest
// document's.
//
// MATERIALIZED runs the picking query as it is written, so its ORDER BY and
// LIMIT can still use the HNSW index. The outer query must not use it, or it
// would lose copies the index didn't get to. That's why it sorts by
// similarity: the index only serves an ORDER BY on the distance itself.
func searchQuery(pick string) string {
	return fmt.Sprintf(`
		WITH picked AS MATERIALIZED (%[1]s),
		texts AS (
			SELECT %[2]s AS same_text
			FROM picked
			GROUP BY 1
			ORDER BY min(distance), 1
			LIMIT $4
		)
		SELECT l.id, l.section, l.text, 1 - (l.embedding <=> $3::vector) AS similarity, d.id, d.title, l.same_text
		FROM (
			SELECT *, %[2]s AS same_text FROM experience_lines
			WHERE user_id = $1 AND embedding_model = $2
		) l
		JOIN texts USING (same_text)
		JOIN documents d ON d.id = l.document_id
		ORDER BY similarity DESC, d.created_at DESC, d.id DESC, l.position`,
		pick, sameText)
}

// candidatesPerResult is how many lines nearestLines picks for each result
// wanted: room for the same line in four documents.
const candidatesPerResult = 4

// nearest returns the user's lines nearest to the vector, among those made by
// the same model, with identical texts as one result.
//
// The HNSW index knows nothing of users: it yields the nearest lines of
// everyone, and Postgres then drops other people's. Two things keep that from
// leaving a user with too few results. An iterative scan makes the index go
// on until enough of the user's lines are found. It can still stop short: at
// hnsw.max_scan_tuples lines, or because no path in the index's graph leads
// to a line. So if there are too few results, for that reason or because most
// candidates were copies of each other, a second query ranks all of the
// user's lines without the index. For a user with few lines
// that is a few more milliseconds, and no line can be missed.
func (s *Store) nearest(ctx context.Context, userID int64, model string, vector []float32, limit int) ([]Result, error) {
	var results []Result
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		// For this transaction only:
		// - relaxed_order may yield lines slightly out of order, where
		//   strict_order would drop them; searchQuery sorts anyway.
		// - ef_search is how many lines the index looks at in one go, and
		//   more of them (the default is 40) means fewer near ones missed.
		// - A plan made for this user, not a cached one for the average
		//   user: which index is best depends on how many lines they have.
		if _, err := tx.Exec(ctx, `
			SET LOCAL hnsw.iterative_scan = relaxed_order;
			SET LOCAL hnsw.ef_search = 100;
			SET LOCAL plan_cache_mode = force_custom_plan`); err != nil {
			return err
		}
		literal := rag.VectorLiteral(vector)
		rows, err := tx.Query(ctx, searchQuery(nearestLines), userID, model, literal, limit, limit*candidatesPerResult)
		if err != nil {
			return err
		}
		if results, err = collectResults(rows); err != nil || len(results) >= limit {
			return err
		}
		if rows, err = tx.Query(ctx, searchQuery(everyLine), userID, model, literal, limit); err != nil {
			return err
		}
		results, err = collectResults(rows)
		return err
	})
	return results, err
}

// collectResults turns searchQuery's rows, one per copy of a text, into one
// Result per text. The first copy is the nearest, so it is the one shown.
func collectResults(rows pgx.Rows) ([]Result, error) {
	results := []Result{}
	byText := map[string]int{} // same_text → its place in results
	var line Result
	var text string
	_, err := pgx.ForEachRow(rows, []any{&line.ID, &line.Section, &line.Text, &line.Similarity,
		&line.Document.ID, &line.Document.Title, &text}, func() error {
		i, seen := byText[text]
		if !seen {
			byText[text] = len(results)
			results = append(results, line)
			return nil
		}
		results[i].alsoIn(line.Document)
		return nil
	})
	return results, err
}

// alsoIn adds another document with the same line, once.
func (r *Result) alsoIn(doc DocumentRef) {
	if doc.ID == r.Document.ID {
		return
	}
	for _, d := range r.AlsoIn {
		if d.ID == doc.ID {
			return
		}
	}
	r.AlsoIn = append(r.AlsoIn, doc)
}
