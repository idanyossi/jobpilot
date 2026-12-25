// Package embedders picks the instance's embedding model by name (ADR-0003).
//
// To add a provider: write its rag.Embedder, give it a name below and a case
// in New. Nothing else needs to know the names.
package embedders

import (
	"fmt"
	"strings"

	"github.com/idanyossi/jobpilot/backend/internal/aikey"
	"github.com/idanyossi/jobpilot/backend/internal/rag"
	"github.com/idanyossi/jobpilot/backend/internal/rag/ollama"
	"github.com/idanyossi/jobpilot/backend/internal/rag/openai"
)

// The names JOBPILOT_EMBEDDER accepts.
const (
	// Ollama embeds with a local model: free, and nothing leaves the machine.
	Ollama = "ollama"
	// Fake makes vectors that carry no meaning, for tests and CI.
	Fake = "fake"
	// OpenAI embeds on each user's own OpenAI key.
	OpenAI = "openai"
)

// Default is the embedder when JOBPILOT_EMBEDDER is not set.
const Default = Ollama

// Names lists every name, for messages.
var Names = []string{Ollama, OpenAI, Fake}

// Deps is what an embedder may need from the rest of the server.
type Deps struct {
	Keys      *aikey.Store // for OpenAI
	OllamaURL string       // for Ollama; "" means its usual address
}

// New returns the embedder called name, or an error that lists the valid names.
func New(name string, d Deps) (rag.Embedder, error) {
	switch name {
	case Ollama:
		return ollama.New(ollama.Options{BaseURL: d.OllamaURL}), nil
	case Fake:
		return rag.FakeEmbedder{}, nil
	case OpenAI:
		return openai.New(d.Keys, openai.Options{}), nil
	default:
		return nil, fmt.Errorf("JOBPILOT_EMBEDDER %q is not a known embedder; use one of: %s",
			name, strings.Join(Names, ", "))
	}
}
