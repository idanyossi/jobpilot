package server

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/idanyossi/jobpilot/backend/internal/experience"
)

// Messages the Experience page shows as they are.
const (
	msgTitleMissing   = "Give it a title, such as “Resume, backend roles”."
	msgTitleTooLong   = "Use at most 200 characters for the title."
	msgKindInvalid    = "Choose whether it’s a resume or a project write-up."
	msgTextMissing    = "Paste the text of your resume or write-up, or upload a .txt or .md file."
	msgTextTooLarge   = "That’s more than 100 KB of text. Split it into smaller documents."
	msgNotText        = "That isn’t plain text. Upload a .txt or .md file, or paste the text."
	msgNoLines        = "JobPilot found no lines to keep in that text. Add your bullets or paragraphs."
	msgDocNotFound    = "There’s no such experience document. It may have been deleted."
	msgBadDocumentReq = "The request wasn’t valid JSON with a title, a kind and the text."
)

// ExperienceStore is what the routes need from the experience package. An
// interface, so the health test can build a server without a database.
type ExperienceStore interface {
	Create(ctx context.Context, userID int64, d experience.Draft) (experience.Document, error)
	Replace(ctx context.Context, userID, id int64, d experience.Draft) (experience.Document, error)
	List(ctx context.Context, userID int64) ([]experience.Summary, error)
	Get(ctx context.Context, userID, id int64) (experience.Document, error)
	Retry(ctx context.Context, userID, id int64) (experience.Document, error)
	Delete(ctx context.Context, userID, id int64) error
}

type experienceRoutes struct {
	store ExperienceStore
	log   *slog.Logger
}

// mount adds the routes. They sit behind requireUser, so there is always a
// signed-in user, and every store call is limited to that user's documents.
func (e experienceRoutes) mount(r chi.Router) {
	r.Get("/experience/documents", e.list)
	r.Post("/experience/documents", e.create)
	r.Get("/experience/documents/{id}", e.get)
	r.Put("/experience/documents/{id}", e.replace)
	r.Delete("/experience/documents/{id}", e.remove)
	r.Post("/experience/documents/{id}/retry", e.retry)
}

// ---------------------------------------------------------------- JSON shapes

type lineStatusJSON struct {
	Pending  int `json:"pending"`
	Embedded int `json:"embedded"`
	Failed   int `json:"failed"`
}

type summaryJSON struct {
	ID         int64          `json:"id"`
	Title      string         `json:"title"`
	Kind       string         `json:"kind"`
	CreatedAt  time.Time      `json:"createdAt"`
	UpdatedAt  time.Time      `json:"updatedAt"`
	LineCount  int            `json:"lineCount"`
	LineStatus lineStatusJSON `json:"lineStatus"`
}

type lineJSON struct {
	ID       int64  `json:"id"`
	Position int    `json:"position"`
	Section  string `json:"section"`
	Text     string `json:"text"`
	Status   string `json:"status"`
	Failure  string `json:"failure,omitempty"`
}

type documentJSON struct {
	summaryJSON
	Text  string     `json:"text"`
	Lines []lineJSON `json:"lines"`
}

type draftJSON struct {
	Title string `json:"title"`
	Kind  string `json:"kind"`
	Text  string `json:"text"`
}

func toSummaryJSON(s experience.Summary) summaryJSON {
	return summaryJSON{
		ID: s.ID, Title: s.Title, Kind: s.Kind, CreatedAt: s.CreatedAt, UpdatedAt: s.UpdatedAt,
		LineCount:  s.Lines(),
		LineStatus: lineStatusJSON{Pending: s.Pending, Embedded: s.Embedded, Failed: s.Failed},
	}
}

func toDocumentJSON(d experience.Document) documentJSON {
	lines := make([]lineJSON, len(d.Lines))
	for i, l := range d.Lines {
		lines[i] = lineJSON{ID: l.ID, Position: l.Position, Section: l.Section, Text: l.Text,
			Status: l.Status, Failure: l.Failure}
	}
	return documentJSON{summaryJSON: toSummaryJSON(d.Summary), Text: d.Text, Lines: lines}
}

// ---------------------------------------------------------------- handlers

func (e experienceRoutes) list(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	docs, err := e.store.List(r.Context(), user.ID)
	if err != nil {
		e.internalError(w, r, err)
		return
	}
	out := make([]summaryJSON, len(docs))
	for i, d := range docs {
		out[i] = toSummaryJSON(d)
	}
	writeJSON(w, http.StatusOK, map[string]any{"documents": out})
}

func (e experienceRoutes) create(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	draft, ok := readDraft(w, r)
	if !ok {
		return
	}
	doc, err := e.store.Create(r.Context(), user.ID, draft)
	if err != nil {
		e.storeError(w, r, err)
		return
	}
	w.Header().Set("Location", "/api/experience/documents/"+strconv.FormatInt(doc.ID, 10))
	writeJSON(w, http.StatusCreated, map[string]any{"document": toDocumentJSON(doc)})
}

func (e experienceRoutes) get(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	id, ok := documentID(w, r)
	if !ok {
		return
	}
	doc, err := e.store.Get(r.Context(), user.ID, id)
	if err != nil {
		e.storeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"document": toDocumentJSON(doc)})
}

func (e experienceRoutes) replace(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	id, ok := documentID(w, r)
	if !ok {
		return
	}
	draft, ok := readDraft(w, r)
	if !ok {
		return
	}
	doc, err := e.store.Replace(r.Context(), user.ID, id, draft)
	if err != nil {
		e.storeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"document": toDocumentJSON(doc)})
}

// retry queues the document's failed lines again.
func (e experienceRoutes) retry(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	id, ok := documentID(w, r)
	if !ok {
		return
	}
	doc, err := e.store.Retry(r.Context(), user.ID, id)
	if err != nil {
		e.storeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"document": toDocumentJSON(doc)})
}

func (e experienceRoutes) remove(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	id, ok := documentID(w, r)
	if !ok {
		return
	}
	if err := e.store.Delete(r.Context(), user.ID, id); err != nil {
		e.storeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// documentID reads the {id} in the path. Anything that isn't a positive
// number can't be a document, so it is "not found", like someone else's.
func documentID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusNotFound, "not_found", msgDocNotFound)
		return 0, false
	}
	return id, true
}

// The largest request body for a document. JSON escapes some characters
// (a line break is two bytes, `\n`), so it allows three times the text limit;
// the store then checks the text itself against experience.MaxTextBytes.
const maxDraftBody = 3*experience.MaxTextBytes + 16<<10

// readDraft decodes a document's JSON body, and writes the error itself
// when it fails: 413 when it's far too large, 400 when it isn't the JSON
// expected.
func readDraft(w http.ResponseWriter, r *http.Request) (experience.Draft, bool) {
	var d draftJSON
	err := decodeJSON(w, r, &d, maxDraftBody)
	var tooLarge *http.MaxBytesError
	switch {
	case errors.As(err, &tooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, "text_too_large", msgTextTooLarge)
		return experience.Draft{}, false
	case err != nil:
		writeError(w, http.StatusBadRequest, "bad_request", msgBadDocumentReq)
		return experience.Draft{}, false
	}
	return experience.Draft{Title: d.Title, Kind: d.Kind, Text: d.Text}, true
}

// storeError answers with the error the store returned: a message for the
// user when it's something they can fix, a 500 otherwise.
func (e experienceRoutes) storeError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, experience.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", msgDocNotFound)
	case errors.Is(err, experience.ErrTitleMissing):
		writeError(w, http.StatusBadRequest, "title_missing", msgTitleMissing)
	case errors.Is(err, experience.ErrTitleTooLong):
		writeError(w, http.StatusBadRequest, "title_too_long", msgTitleTooLong)
	case errors.Is(err, experience.ErrKindInvalid):
		writeError(w, http.StatusBadRequest, "kind_invalid", msgKindInvalid)
	case errors.Is(err, experience.ErrTextMissing):
		writeError(w, http.StatusBadRequest, "text_missing", msgTextMissing)
	case errors.Is(err, experience.ErrTextTooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, "text_too_large", msgTextTooLarge)
	case errors.Is(err, experience.ErrNotText):
		writeError(w, http.StatusBadRequest, "not_text", msgNotText)
	case errors.Is(err, experience.ErrNoLines):
		writeError(w, http.StatusBadRequest, "no_lines", msgNoLines)
	default:
		e.internalError(w, r, err)
	}
}

func (e experienceRoutes) internalError(w http.ResponseWriter, r *http.Request, err error) {
	e.log.ErrorContext(r.Context(), "request failed", "path", r.URL.Path, "err", err)
	writeError(w, http.StatusInternalServerError, "internal", msgInternal)
}
