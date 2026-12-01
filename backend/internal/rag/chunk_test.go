package rag

import (
	"strings"
	"testing"
)

func words(n int, prefix string) string {
	w := make([]string, n)
	for i := range w {
		w[i] = prefix
	}
	return strings.Join(w, " ")
}

func TestSplitPacksShortParagraphs(t *testing.T) {
	text := "Go developer.\n\nBuilt APIs.\n\nLikes Postgres."
	got := Split(text, ChunkOptions{MaxWords: 50})
	if len(got) != 1 {
		t.Fatalf("want 1 chunk, got %d: %+v", len(got), got)
	}
	if got[0].Text != "Go developer. Built APIs. Likes Postgres." {
		t.Fatalf("unexpected text %q", got[0].Text)
	}
}

func TestSplitStartsNewChunkWhenFull(t *testing.T) {
	text := words(8, "a") + "\n\n" + words(8, "b")
	got := Split(text, ChunkOptions{MaxWords: 10})
	if len(got) != 2 {
		t.Fatalf("want 2 chunks, got %d", len(got))
	}
	if got[1].Index != 1 {
		t.Fatalf("indexes not sequential: %+v", got)
	}
}

func TestSplitLongParagraphWithOverlap(t *testing.T) {
	ws := make([]string, 25)
	for i := range ws {
		ws[i] = string(rune('a' + i))
	}
	got := Split(strings.Join(ws, " "), ChunkOptions{MaxWords: 10, OverlapWords: 2})
	if len(got) < 3 {
		t.Fatalf("want >=3 chunks, got %d: %+v", len(got), got)
	}
	// Second chunk must start with the last 2 words of the first.
	first := strings.Fields(got[0].Text)
	second := strings.Fields(got[1].Text)
	if first[8] != second[0] || first[9] != second[1] {
		t.Fatalf("no overlap: %v / %v", first, second)
	}
	// No word lost: last word must appear in the last chunk.
	last := strings.Fields(got[len(got)-1].Text)
	if last[len(last)-1] != "y" {
		t.Fatalf("lost tail words: %v", last)
	}
}

func TestSplitEmpty(t *testing.T) {
	if got := Split("  \n\n  ", DefaultChunkOptions); len(got) != 0 {
		t.Fatalf("want 0 chunks, got %d", len(got))
	}
}
