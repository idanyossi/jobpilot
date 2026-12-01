package rag

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"math"
)

// EmbeddingDim must match the vector(N) column in the migrations.
const EmbeddingDim = 1536

// Embedder turns text into vectors. Real implementations call a provider
// (OpenAI, Voyage, ...) with the user's own API key.
type Embedder interface {
	Embed(ctx context.Context, texts []string) ([][]float32, error)
}

// FakeEmbedder returns deterministic unit vectors derived from a hash of the text.
// Useful for tests and for running the app locally without an API key.
// Identical texts get identical vectors; it has no semantic meaning.
type FakeEmbedder struct{}

// Embed implements Embedder.
func (FakeEmbedder) Embed(_ context.Context, texts []string) ([][]float32, error) {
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
