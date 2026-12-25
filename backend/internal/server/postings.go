package server

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/idanyossi/jobpilot/backend/internal/postings"
)

// Messages the Job postings pages show as they are.
const (
	msgCompanyMissing = "Give the company’s name, such as “Kettleby Freight”."
	msgCompanyTooLong = "Use at most 200 characters for the company."
	msgPostingTitle   = "Give the posting’s title, such as “Senior Backend Engineer”."
	msgPostingTitleLn = "Use at most 200 characters for the title."
	msgURLInvalid     = "Use a link that starts with http:// or https://, or leave it empty."
	msgURLTooLong     = "That link is longer than 2,000 characters. Use a shorter one, or leave it empty."
	msgPostingText    = "Paste the text of the job posting."
	msgPostingTooBig  = "That’s more than 100 KB of text. Paste only the posting itself."
	msgPostingNotText = "That isn’t plain text. Copy the text of the posting and paste it here."
	msgPostingMissing = "There’s no such job posting. It may have been deleted."
	msgBadPostingReq  = "The request wasn’t valid JSON with a company, a title, a link and the text."
)

// PostingStore is what the routes need from the postings package. An
// interface, so the health test can build a server without a database.
type PostingStore interface {
	Create(ctx context.Context, userID int64, d postings.Draft) (postings.Posting, error)
	Update(ctx context.Context, userID, id int64, d postings.Draft) (postings.Posting, error)
	List(ctx context.Context, userID int64) ([]postings.Summary, error)
	Get(ctx context.Context, userID, id int64) (postings.Posting, error)
	Delete(ctx context.Context, userID, id int64) error
}

type postingRoutes struct {
	store   PostingStore
	matches MatchStore
	log     *slog.Logger
}

// mount adds the routes. They sit behind requireUser, so there is always a
// signed-in user, and every store call is limited to that user's postings.
func (p postingRoutes) mount(r chi.Router) {
	r.Get("/postings", p.list)
	r.Post("/postings", p.create)
	r.Get("/postings/{id}", p.get)
	r.Put("/postings/{id}", p.update)
	r.Delete("/postings/{id}", p.remove)
	r.Get("/postings/{id}/match", p.match)
	r.Post("/postings/{id}/match/retry", p.retryMatch)
}

type postingSummaryJSON struct {
	ID        int64     `json:"id"`
	Company   string    `json:"company"`
	Title     string    `json:"title"`
	URL       string    `json:"url"` // "" when there is no link
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

type postingJSON struct {
	postingSummaryJSON
	Text string `json:"text"`
}

type postingDraftJSON struct {
	Company string `json:"company"`
	Title   string `json:"title"`
	URL     string `json:"url"`
	Text    string `json:"text"`
}

func toPostingSummaryJSON(s postings.Summary) postingSummaryJSON {
	return postingSummaryJSON{ID: s.ID, Company: s.Company, Title: s.Title, URL: s.URL,
		CreatedAt: s.CreatedAt, UpdatedAt: s.UpdatedAt}
}

func toPostingJSON(p postings.Posting) postingJSON {
	return postingJSON{postingSummaryJSON: toPostingSummaryJSON(p.Summary), Text: p.Text}
}

func (p postingRoutes) list(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	found, err := p.store.List(r.Context(), user.ID)
	if err != nil {
		p.internalError(w, r, err)
		return
	}
	out := make([]postingSummaryJSON, len(found))
	for i, s := range found {
		out[i] = toPostingSummaryJSON(s)
	}
	writeJSON(w, http.StatusOK, map[string]any{"postings": out})
}

func (p postingRoutes) create(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	draft, ok := readPostingDraft(w, r)
	if !ok {
		return
	}
	posting, err := p.store.Create(r.Context(), user.ID, draft)
	if err != nil {
		p.storeError(w, r, err)
		return
	}
	w.Header().Set("Location", "/api/postings/"+strconv.FormatInt(posting.ID, 10))
	writeJSON(w, http.StatusCreated, map[string]any{"posting": toPostingJSON(posting)})
}

func (p postingRoutes) get(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	id, ok := postingID(w, r)
	if !ok {
		return
	}
	posting, err := p.store.Get(r.Context(), user.ID, id)
	if err != nil {
		p.storeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"posting": toPostingJSON(posting)})
}

func (p postingRoutes) update(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	id, ok := postingID(w, r)
	if !ok {
		return
	}
	draft, ok := readPostingDraft(w, r)
	if !ok {
		return
	}
	posting, err := p.store.Update(r.Context(), user.ID, id, draft)
	if err != nil {
		p.storeError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"posting": toPostingJSON(posting)})
}

func (p postingRoutes) remove(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	id, ok := postingID(w, r)
	if !ok {
		return
	}
	if err := p.store.Delete(r.Context(), user.ID, id); err != nil {
		p.storeError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// postingID reads the {id} in the path. Anything that isn't a positive
// number can't be a posting, so it is "not found", like someone else's.
func postingID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusNotFound, "not_found", msgPostingMissing)
		return 0, false
	}
	return id, true
}

// JSON escapes some characters (a line break is two bytes), so a body may be
// three times the text limit; the store then checks the text itself.
const maxPostingBody = 3*postings.MaxTextBytes + 16<<10

func readPostingDraft(w http.ResponseWriter, r *http.Request) (postings.Draft, bool) {
	var d postingDraftJSON
	err := decodeJSON(w, r, &d, maxPostingBody)
	var tooLarge *http.MaxBytesError
	switch {
	case errors.As(err, &tooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, "text_too_large", msgPostingTooBig)
		return postings.Draft{}, false
	case err != nil:
		writeError(w, http.StatusBadRequest, "bad_request", msgBadPostingReq)
		return postings.Draft{}, false
	}
	return postings.Draft{Company: d.Company, Title: d.Title, URL: d.URL, Text: d.Text}, true
}

func (p postingRoutes) storeError(w http.ResponseWriter, r *http.Request, err error) {
	switch {
	case errors.Is(err, postings.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", msgPostingMissing)
	case errors.Is(err, postings.ErrCompanyMissing):
		writeError(w, http.StatusBadRequest, "company_missing", msgCompanyMissing)
	case errors.Is(err, postings.ErrCompanyTooLong):
		writeError(w, http.StatusBadRequest, "company_too_long", msgCompanyTooLong)
	case errors.Is(err, postings.ErrTitleMissing):
		writeError(w, http.StatusBadRequest, "title_missing", msgPostingTitle)
	case errors.Is(err, postings.ErrTitleTooLong):
		writeError(w, http.StatusBadRequest, "title_too_long", msgPostingTitleLn)
	case errors.Is(err, postings.ErrURLInvalid):
		writeError(w, http.StatusBadRequest, "url_invalid", msgURLInvalid)
	case errors.Is(err, postings.ErrURLTooLong):
		writeError(w, http.StatusBadRequest, "url_too_long", msgURLTooLong)
	case errors.Is(err, postings.ErrTextMissing):
		writeError(w, http.StatusBadRequest, "text_missing", msgPostingText)
	case errors.Is(err, postings.ErrTextTooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, "text_too_large", msgPostingTooBig)
	case errors.Is(err, postings.ErrNotText):
		writeError(w, http.StatusBadRequest, "not_text", msgPostingNotText)
	default:
		p.internalError(w, r, err)
	}
}

func (p postingRoutes) internalError(w http.ResponseWriter, r *http.Request, err error) {
	p.log.ErrorContext(r.Context(), "request failed", "path", r.URL.Path, "err", err)
	writeError(w, http.StatusInternalServerError, "internal", msgInternal)
}
