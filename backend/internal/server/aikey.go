package server

import (
	"context"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/idanyossi/jobpilot/backend/internal/aikey"
)

// Messages the Settings page shows as they are. None of them, and nothing
// else in these routes, may ever include the key.
const (
	msgKeyRejected    = "OpenAI didn’t accept this key. Check that you copied all of it, and that it’s still active."
	msgKeyUnavailable = "We couldn’t reach OpenAI to check the key, so it wasn’t saved. Try again in a moment."
	msgKeyBadFormat   = "That doesn’t look like an API key. Paste the whole key, with no spaces."
	msgKeyProvider    = "Choose OpenAI as the provider."
	msgKeyBadRequest  = "The request wasn’t valid JSON with a provider and a key."
)

// KeyStore is what the routes need from the aikey package.
type KeyStore interface {
	Save(ctx context.Context, userID int64, provider aikey.Provider, key string) (aikey.Status, error)
	Get(ctx context.Context, userID int64) (aikey.Status, error)
	Remove(ctx context.Context, userID int64) error
}

type keyRoutes struct {
	store KeyStore
	log   authRoutes
}

// mount adds the routes behind requireUser. No route returns the key.
func (k keyRoutes) mount(r chi.Router) {
	r.Get("/account/ai-key", k.get)
	r.Put("/account/ai-key", k.put)
	r.Delete("/account/ai-key", k.remove)
}

// keyJSON is the only shape in which a key is ever shown.
type keyJSON struct {
	Configured bool   `json:"configured"`
	Provider   string `json:"provider,omitempty"`
	Hint       string `json:"hint,omitempty"`
}

func keyView(s aikey.Status) keyJSON {
	return keyJSON{Configured: true, Provider: string(s.Provider), Hint: s.Hint}
}

func (k keyRoutes) get(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	st, err := k.store.Get(r.Context(), user.ID)
	switch {
	case errors.Is(err, aikey.ErrNoKey):
		writeJSON(w, http.StatusOK, keyJSON{})
	case err != nil:
		k.log.internalError(w, r, err)
	default:
		writeJSON(w, http.StatusOK, keyView(st))
	}
}

type keyUpload struct {
	Provider string `json:"provider"`
	Key      string `json:"key"`
}

func (k keyRoutes) put(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	var up keyUpload
	if !decodeKey(w, r, &up) {
		return
	}
	st, err := k.store.Save(r.Context(), user.ID, aikey.Provider(up.Provider), up.Key)
	switch {
	case errors.Is(err, aikey.ErrUnknownProvider):
		writeError(w, http.StatusBadRequest, "unknown_provider", msgKeyProvider)
	case errors.Is(err, aikey.ErrBadFormat):
		writeError(w, http.StatusBadRequest, "key_bad_format", msgKeyBadFormat)
	case errors.Is(err, aikey.ErrRejected):
		writeError(w, http.StatusUnprocessableEntity, "key_rejected", msgKeyRejected)
	case errors.Is(err, aikey.ErrUnavailable):
		writeError(w, http.StatusBadGateway, "provider_unavailable", msgKeyUnavailable)
	case err != nil:
		k.log.internalError(w, r, err)
	default:
		writeJSON(w, http.StatusOK, keyView(st))
	}
}

// decodeKey reads the body without ever echoing it: a decoding error says
// nothing but that the request was bad.
func decodeKey(w http.ResponseWriter, r *http.Request, v *keyUpload) bool {
	if err := decodeJSON(w, r, v, 4<<10); err != nil {
		writeError(w, http.StatusBadRequest, "bad_request", msgKeyBadRequest)
		return false
	}
	return true
}

func (k keyRoutes) remove(w http.ResponseWriter, r *http.Request) {
	user, _ := userFrom(r.Context())
	if err := k.store.Remove(r.Context(), user.ID); err != nil {
		k.log.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
