// Package rag contains the retrieval-augmented generation building blocks:
// chunking, embedding, and retrieval.
package rag

import (
	"strings"
	"unicode"
)

// Chunk is one passage of a document, ready to be embedded.
type Chunk struct {
	Index int
	Text  string
}

// ChunkOptions controls how text is split. Sizes are measured in words, which is
// a cheap, provider-independent stand-in for tokens (~0.75 words per token).
type ChunkOptions struct {
	MaxWords     int // target maximum words per chunk
	OverlapWords int // words repeated from the end of the previous chunk
}

// DefaultChunkOptions suits resumes and job postings: short, dense documents.
var DefaultChunkOptions = ChunkOptions{MaxWords: 120, OverlapWords: 20}

// Split breaks text into overlapping chunks. It first splits on blank lines
// (paragraphs / resume sections) and packs paragraphs together until MaxWords;
// a single paragraph longer than MaxWords is split by words with overlap.
func Split(text string, opts ChunkOptions) []Chunk {
	if opts.MaxWords <= 0 {
		opts = DefaultChunkOptions
	}
	if opts.OverlapWords < 0 || opts.OverlapWords >= opts.MaxWords {
		opts.OverlapWords = 0
	}

	var chunks []Chunk
	var cur []string
	flush := func() {
		if len(cur) == 0 {
			return
		}
		chunks = append(chunks, Chunk{Index: len(chunks), Text: strings.Join(cur, " ")})
		cur = nil
	}

	for _, para := range paragraphs(text) {
		words := strings.FieldsFunc(para, unicode.IsSpace)
		if len(words) == 0 {
			continue
		}
		if len(cur)+len(words) <= opts.MaxWords {
			cur = append(cur, words...)
			continue
		}
		flush()
		// Long paragraph: sliding window.
		step := opts.MaxWords - opts.OverlapWords
		for start := 0; start < len(words); start += step {
			end := min(start+opts.MaxWords, len(words))
			if end-start < opts.MaxWords && end == len(words) && start > 0 {
				// Keep the tail in `cur` so it can merge with the next paragraph.
				cur = append(cur, words[start:end]...)
				break
			}
			cur = append(cur, words[start:end]...)
			flush()
			if end == len(words) {
				break
			}
		}
	}
	flush()
	return chunks
}

func paragraphs(text string) []string {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	return strings.Split(text, "\n\n")
}
