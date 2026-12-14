package server

import (
	"fmt"
	"net/http"
)

const msgCrossOrigin = "This request came from another website, so it was refused."

// sameOrigin is the second CSRF defence (the first is the cookie's
// SameSite=Lax). It refuses every state-changing request (POST, PUT, PATCH,
// DELETE) that a browser says came from another origin.
//
// It uses the standard library's http.CrossOriginProtection (Go 1.25). That
// reads Sec-Fetch-Site, a header the browser sets and page scripts can't
// change, and falls back to comparing Origin with Host for older browsers.
// A request with neither header isn't from a browser (curl, a test), so
// it carries no cookie an attacker could ride on, and is let through.
//
// trusted lists other origins that may call the API, such as the Vite dev
// server when it calls the API directly instead of through its proxy.
func sameOrigin(trusted []string) (func(http.Handler) http.Handler, error) {
	protection := http.NewCrossOriginProtection()
	for _, origin := range trusted {
		if err := protection.AddTrustedOrigin(origin); err != nil {
			return nil, fmt.Errorf("server: trusted origin %q: %w", origin, err)
		}
	}
	protection.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, http.StatusForbidden, "cross_origin", msgCrossOrigin)
	}))
	return protection.Handler, nil
}
