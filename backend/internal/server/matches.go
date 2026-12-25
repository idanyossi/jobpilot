package server

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/idanyossi/jobpilot/backend/internal/matching"
)

// MatchStore is what the routes need from the matching package.
type MatchStore interface {
	Get(ctx context.Context, userID, postingID int64) (matching.Match, error)
	Retry(ctx context.Context, userID, postingID int64) (matching.Match, error)
}

// matchJSON is a posting's Match. Which properties are there depends on the
// status: waitingFor when waiting, failure when failed, the rest when ready.
type matchJSON struct {
	Status     string `json:"status"` // waiting, ready or failed
	WaitingFor string `json:"waitingFor,omitempty"`
	Failure    string `json:"failure,omitempty"`

	Score        *int              `json:"score,omitempty"` // missing when there are no Requirements
	Model        string            `json:"model,omitempty"`
	FinishedAt   *time.Time        `json:"finishedAt,omitempty"`
	LinesMissed  int               `json:"linesMissed,omitempty"`
	Requirements []requirementJSON `json:"requirements,omitempty"`
}

type requirementJSON struct {
	Text     string          `json:"text"`
	MustHave bool            `json:"mustHave"`
	Verdict  string          `json:"verdict"` // shown, partly_shown or not_shown
	Reason   string          `json:"reason"`  // "" for a Gap, or when a cited line was deleted
	Lines    []citedLineJSON `json:"lines"`
}

type citedLineJSON struct {
	ID       int64           `json:"id"`
	Section  string          `json:"section"`
	Text     string          `json:"text"`
	Document documentRefJSON `json:"document"`
}

func toMatchJSON(m matching.Match) matchJSON {
	out := matchJSON{Status: m.Status, WaitingFor: string(m.Waiting), Failure: m.Failure}
	if m.Status == matching.StatusPending {
		out.Status = "waiting"
	}
	if m.Status != matching.StatusReady {
		return out
	}
	out.Score, out.Model, out.FinishedAt, out.LinesMissed = m.Score, m.Model, m.FinishedAt, m.LinesMissed
	for _, r := range m.Requirements {
		req := requirementJSON{Text: r.Text, MustHave: r.MustHave, Verdict: string(r.Verdict),
			Reason: r.Reason, Lines: []citedLineJSON{}}
		for _, l := range r.Lines {
			req.Lines = append(req.Lines, citedLineJSON{ID: l.ID, Section: l.Section, Text: l.Text,
				Document: documentRefJSON{ID: l.DocumentID, Title: l.DocumentTitle}})
		}
		out.Requirements = append(out.Requirements, req)
	}
	return out
}

func (p postingRoutes) match(w http.ResponseWriter, r *http.Request) {
	p.answerMatch(w, r, p.matches.Get)
}

func (p postingRoutes) retryMatch(w http.ResponseWriter, r *http.Request) {
	p.answerMatch(w, r, p.matches.Retry)
}

func (p postingRoutes) answerMatch(w http.ResponseWriter, r *http.Request,
	do func(ctx context.Context, userID, postingID int64) (matching.Match, error)) {
	user, _ := userFrom(r.Context())
	id, ok := postingID(w, r)
	if !ok {
		return
	}
	m, err := do(r.Context(), user.ID, id)
	switch {
	case errors.Is(err, matching.ErrNotFound):
		writeError(w, http.StatusNotFound, "not_found", msgPostingMissing)
	case err != nil:
		p.internalError(w, r, err)
	default:
		writeJSON(w, http.StatusOK, map[string]any{"match": toMatchJSON(m)})
	}
}
