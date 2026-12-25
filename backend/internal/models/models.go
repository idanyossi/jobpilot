// Package models picks the instance's language model by name, as
// internal/embedders picks its embedding model.
//
// To add a provider: write its llm.Model, give it a name below and a case in
// New. Nothing else needs to know the names.
package models

import (
	"fmt"
	"strings"

	"github.com/idanyossi/jobpilot/backend/internal/llm"
	"github.com/idanyossi/jobpilot/backend/internal/matching"
)

// Fake compares words instead of understanding them, for tests and CI.
const Fake = "fake"

// Default is the model when JOBPILOT_MATCHER is not set. Until there is a real
// one (#83) it is the fake, and the posting page says so.
const Default = Fake

// Names lists every name, for messages.
var Names = []string{Fake}

// New returns the model called name, or an error that lists the valid names.
func New(name string) (llm.Model, error) {
	switch name {
	case Fake:
		return matching.FakeModel{}, nil
	default:
		return nil, fmt.Errorf("JOBPILOT_MATCHER %q is not a known model; use one of: %s",
			name, strings.Join(Names, ", "))
	}
}
