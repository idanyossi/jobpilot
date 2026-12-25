// Package llm is the interface to a language model that answers in JSON.
// Which providers exist is up to internal/models.
package llm

import (
	"context"
	"encoding/json"
)

// Request is one question to a model.
type Request struct {
	// Instructions are JobPilot's own words. They never contain anything a
	// user, a Job posting or a model wrote.
	Instructions string
	// Data is what the instructions are about, as JSON made by json.Marshal.
	// It is untrusted: a provider sends it with Message, apart from the
	// instructions (as the user's message, not the system's).
	Data json.RawMessage
	// Schema is the JSON schema the answer must fit. A provider that can
	// constrain its output passes it on.
	Schema json.RawMessage
	// Attempt counts from 0. A model called with a fixed seed adds it to the
	// seed, or asking again would only bring the same wrong answer.
	Attempt int
}

// Message is the data between delimiters. json.Marshal writes every < and >
// inside a text as \u003c and \u003e, so no text can close the block early.
func (r Request) Message() string {
	return "<data>\n" + string(r.Data) + "\n</data>"
}

// Model is a language model. An instance uses exactly one, chosen in config
// separately from its embedder.
type Model interface {
	// Name is stored with everything the model makes.
	Name() string
	// Answer returns JSON that should fit r.Schema; the caller checks it.
	// The data belongs to userID: a hosted provider is called with that
	// user's own API key, and a local model ignores it.
	//
	// It never shortens the data to fit the model: data that is too long is a
	// *Failure. Its errors are logged, so they never contain the data, the
	// answer or a key.
	Answer(ctx context.Context, userID int64, r Request) (json.RawMessage, error)
}

// Failure is a model's error with a sentence for the person it was working
// for, such as "The local model isn’t running. Start Ollama, then try again."
// Any other error is only logged.
type Failure struct {
	Reason string // what to show; "" for a general sentence
	Err    error  // what to log
}

func (f *Failure) Error() string {
	switch {
	case f.Err == nil:
		return f.Reason
	case f.Reason == "":
		return f.Err.Error()
	}
	return f.Reason + ": " + f.Err.Error()
}

// Unwrap lets errors.Is and errors.As see the cause.
func (f *Failure) Unwrap() error { return f.Err }
