package rag

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"math"
	"strconv"
)

// EmbeddingDim must match the vector(N) column in the migrations.
const EmbeddingDim = 1536

// Embedder turns text into vectors. An instance uses exactly one, chosen in
// config (ADR-0003).
type Embedder interface {
	// Model names the model that makes the vectors. It is stored with each
	// one, because vectors from different models can't be compared.
	Model() string
	// Embed returns one vector of EmbeddingDim numbers per text, in order.
	// The texts all belong to one user, userID: a hosted provider is called
	// with that user's own API key, and a local model ignores it.
	Embed(ctx context.Context, userID int64, texts []string) ([][]float32, error)
}

// Failure is an embedding error with a sentence for the person whose text it
// was, such as "The local model isn’t running. Start Ollama, then try again."
// Any other error is only logged, since it may say too much or mean nothing
// to them.
type Failure struct {
	Reason string // what to show
	Err    error  // what to log
}

func (f *Failure) Error() string {
	if f.Err == nil {
		return f.Reason
	}
	return f.Reason + ": " + f.Err.Error()
}

// Unwrap lets errors.Is and errors.As see the cause.
func (f *Failure) Unwrap() error { return f.Err }

// CheckVectors reports an embedder's answer that can't be stored: the wrong
// number of vectors, the wrong length, a number that isn't finite, or only
// zeros, which have no direction and so no cosine distance to anything.
func CheckVectors(vectors [][]float32, texts int) error {
	if len(vectors) != texts {
		return fmt.Errorf("rag: got %d vectors for %d texts", len(vectors), texts)
	}
	for i, v := range vectors {
		if len(v) != EmbeddingDim {
			return fmt.Errorf("rag: vector %d has %d dimensions, want %d", i, len(v), EmbeddingDim)
		}
		zero := true
		for _, x := range v {
			zero = zero && x == 0
			if math.IsNaN(float64(x)) || math.IsInf(float64(x), 0) {
				return fmt.Errorf("rag: vector %d has a number that isn't finite", i)
			}
		}
		if zero {
			return fmt.Errorf("rag: vector %d is all zeros", i)
		}
	}
	return nil
}

// VectorLiteral writes a vector the way pgvector reads it: "[0.1,-0.2]".
func VectorLiteral(v []float32) string {
	b := make([]byte, 0, len(v)*12+2)
	b = append(b, '[')
	for i, x := range v {
		if i > 0 {
			b = append(b, ',')
		}
		b = strconv.AppendFloat(b, float64(x), 'g', -1, 32)
	}
	return string(append(b, ']'))
}

// FakeEmbedder returns deterministic unit vectors derived from a hash of the text.
// Useful for tests and for running the app locally without an API key.
// Identical texts get identical vectors; it has no semantic meaning.
type FakeEmbedder struct{}

// Model implements Embedder.
func (FakeEmbedder) Model() string { return "fake" }

// Embed implements Embedder.
func (FakeEmbedder) Embed(_ context.Context, _ int64, texts []string) ([][]float32, error) {
	out := make([][]float32, len(texts))
	for i, t := range texts {
		out[i] = hashVector(t, EmbeddingDim)
	}
	return out, nil
}

func hashVector(s string, dim int) []float32 {
	v := make([]float32, dim)
	seed := sha256.Sum256([]byte(s))
	var norm float64
	for i := range v {
		h := sha256.Sum256(append(seed[:], byte(i), byte(i>>8)))
		x := float64(binary.LittleEndian.Uint32(h[:4]))/math.MaxUint32*2 - 1 // in [-1, 1]
		v[i] = float32(x)
		norm += x * x
	}
	norm = math.Sqrt(norm)
	for i := range v {
		v[i] = float32(float64(v[i]) / norm)
	}
	return v
}
