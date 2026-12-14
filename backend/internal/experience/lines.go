package experience

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/idanyossi/jobpilot/backend/internal/rag"
)

// Line is one Experience line as the splitter finds it, before it is stored:
// a bullet or a short paragraph, and the heading it sits under.
type Line struct {
	// Section is the nearest heading above the line, such as "Kettleby
	// Freight — Senior Backend Engineer, 2023–present", or "" before the
	// first heading.
	Section string
	Text    string
}

// MaxLineWords is the longest a line may be. A longer paragraph or bullet is
// split at sentence ends, and a sentence longer than this falls back to the
// word-window chunker (rag.Split). Resume bullets are 15–35 words, so this
// only affects prose, such as a project write-up.
const MaxLineWords = 60

// SplitLines turns a document's text into its Experience lines, in order.
//
// It reads plain text and Markdown the way a person would:
//   - every bullet ("-", "*", "•", "1." …) is one line, with its wrapped
//     continuation lines;
//   - every other paragraph is one line, unless it is longer than
//     MaxLineWords;
//   - headings are not lines but label the lines under them. A heading is a
//     Markdown heading ("## Experience"), an underlined line, a bold-only
//     line, an ALL CAPS or "Ending:" line, or a short title-like line (no
//     full stop) that stands alone or sits right above bullets, such as
//     "Kettleby Freight — Senior Backend Engineer, 2023–present".
//
// A heading with nothing under it, such as a job with no bullets, is kept as
// a line of the section above it, so no experience is lost.
func SplitLines(text string) []Line {
	s := splitter{}
	blocks := readBlocks(text)
	for _, b := range blocks {
		switch b.kind {
		case headingBlock:
			s.openHeading(b.rank, b.lines[0])
		case bulletBlock:
			s.addText(strings.Join(b.lines, " "))
		case paragraphBlock:
			s.addParagraph(b)
		}
	}
	s.closeHeadings(0)
	return s.lines
}

// ------------------------------------------------------------ reading blocks

type blockKind int

const (
	paragraphBlock blockKind = iota
	bulletBlock
	headingBlock
)

// A block is a run of the text with one meaning: a paragraph (its lines), a
// bullet (its first line and continuations) or a heading (one line).
type block struct {
	kind  blockKind
	lines []string
	rank  int // headings: 1 is the top level
	// tight: a paragraph that runs straight into a bullet, with no blank line
	// between them, like a job title above its bullets.
	tight bool
}

var (
	atxHeading = regexp.MustCompile(`^#{1,6}\s+`)
	// The optional closing hashes of "## Skills ##".
	atxClosing = regexp.MustCompile(`\s+#+$`)
	// "-", "*", "+", the usual bullet glyphs, dashes, or "1." / "1)".
	bulletMark = regexp.MustCompile(`^(?:[-*+•·▪◦‣●○■□➤►–—]|\d{1,2}[.)])\s+`)
	// A Markdown thematic break or setext underline: "---", "***", "===".
	ruleLine = regexp.MustCompile(`^(?:-{3,}|\*{3,}|_{3,}|={3,})$`)
)

// readBlocks reads the text line by line into blocks.
func readBlocks(text string) []block {
	text = strings.NewReplacer("\r\n", "\n", "\r", "\n").Replace(text)

	var blocks []block
	var cur *block
	closeBlock := func() {
		if cur != nil {
			blocks = append(blocks, *cur)
			cur = nil
		}
	}

	for _, raw := range strings.Split(text, "\n") {
		line := strings.TrimSpace(raw)
		indented := line != "" && (raw[0] == ' ' || raw[0] == '\t')
		switch {
		case line == "":
			closeBlock()

		case atxHeading.MatchString(line):
			closeBlock()
			level := strings.IndexFunc(line, func(r rune) bool { return r != '#' })
			title := atxClosing.ReplaceAllString(strings.TrimSpace(line[level:]), "")
			blocks = append(blocks, block{kind: headingBlock, rank: level, lines: []string{title}})

		case ruleLine.MatchString(line):
			// Under a one-line paragraph, "===" or "---" makes it a heading
			// (setext). Anywhere else it only separates.
			if cur != nil && cur.kind == paragraphBlock && len(cur.lines) == 1 && line[0] != '*' && line[0] != '_' {
				rank := 2
				if line[0] == '=' {
					rank = 1
				}
				blocks = append(blocks, block{kind: headingBlock, rank: rank, lines: cur.lines})
				cur = nil
				continue
			}
			closeBlock()

		case bulletMark.MatchString(line):
			if cur != nil && cur.kind == paragraphBlock {
				cur.tight = true
			}
			closeBlock()
			cur = &block{kind: bulletBlock, lines: []string{bulletMark.ReplaceAllString(line, "")}}

		case cur != nil && cur.kind == bulletBlock:
			// A wrapped bullet goes on indented, or in lower case. An
			// unindented capitalised line starts something new, such as the
			// next job's title.
			if indented || !startsUpper(line) {
				cur.lines = append(cur.lines, line)
				continue
			}
			closeBlock()
			cur = &block{kind: paragraphBlock, lines: []string{line}}

		case cur != nil:
			cur.lines = append(cur.lines, line)

		default:
			cur = &block{kind: paragraphBlock, lines: []string{line}}
		}
	}
	closeBlock()
	return blocks
}

// ------------------------------------------------------------ headings

// strongHeading recognises a line that is a heading by its form alone: bold
// only ("**Projects**"), ALL CAPS ("WORK EXPERIENCE"), or a short line ending
// in a colon ("Skills:"). It returns the heading's rank and its text.
func strongHeading(line string) (rank int, title string, ok bool) {
	words := len(strings.Fields(line))
	for _, mark := range []string{"**", "__"} {
		inner, found := strings.CutPrefix(line, mark)
		inner, closed := strings.CutSuffix(strings.TrimSuffix(inner, ":"), mark)
		if found && closed && inner != "" && !strings.Contains(inner, mark) {
			return 3, strings.TrimSuffix(strings.TrimSpace(inner), ":"), true
		}
	}
	if words > 6 || utf8.RuneCountInString(line) > 60 {
		return 0, "", false
	}
	if allCaps(line) {
		return 2, strings.TrimSuffix(line, ":"), true
	}
	if strings.HasSuffix(line, ":") && strings.Count(line, ":") == 1 {
		return 2, strings.TrimSuffix(line, ":"), true
	}
	return 0, "", false
}

// weakHeading recognises a line that may be a heading, depending on where it
// sits: short, capitalised, with no sentence punctuation at the end, and not
// an email address or link ("Acme Corp — Backend Engineer, 2020–2023").
func weakHeading(line string) bool {
	line = cleanInline(line)
	if len(strings.Fields(line)) > 12 || utf8.RuneCountInString(line) > 90 || !startsUpper(line) {
		return false
	}
	if strings.ContainsAny(line, "@") || strings.Contains(line, "://") || strings.Contains(line, ": ") {
		return false
	}
	last, _ := utf8.DecodeLastRuneInString(line)
	return !strings.ContainsRune(".!?;,", last)
}

func allCaps(s string) bool {
	letters := 0
	for _, r := range s {
		if unicode.IsLetter(r) {
			if !unicode.IsUpper(r) {
				return false
			}
			letters++
		}
	}
	return letters >= 2
}

func startsUpper(s string) bool {
	r, _ := utf8.DecodeRuneInString(s)
	return unicode.IsUpper(r) || unicode.IsDigit(r)
}

// ------------------------------------------------------------ the splitter

// splitter turns blocks into lines, keeping a stack of the open headings.
type splitter struct {
	lines    []Line
	headings []openHeading
}

type openHeading struct {
	rank     int
	title    string
	lines    int  // lines directly under it
	children bool // headings under it
}

func (s *splitter) section() string {
	if len(s.headings) == 0 {
		return ""
	}
	return s.headings[len(s.headings)-1].title
}

func (s *splitter) openHeading(rank int, title string) {
	title = cleanInline(title)
	if title == "" {
		return
	}
	s.closeHeadings(rank)
	if len(s.headings) > 0 {
		s.headings[len(s.headings)-1].children = true
	}
	s.headings = append(s.headings, openHeading{rank: rank, title: title})
}

// closeHeadings closes every open heading of this rank or deeper. A closed
// heading that never had a line or a heading under it, such as a job title
// with no bullets, becomes a line itself, in the section above it.
func (s *splitter) closeHeadings(rank int) {
	for len(s.headings) > 0 {
		h := s.headings[len(s.headings)-1]
		if h.rank < rank {
			return
		}
		s.headings = s.headings[:len(s.headings)-1]
		if h.lines == 0 && !h.children {
			s.add(h.title)
		}
	}
}

// addParagraph adds a paragraph block, finding any headings inside it.
func (s *splitter) addParagraph(b block) {
	lines := b.lines
	strong := false
	for len(lines) > 0 {
		rank, title, ok := strongHeading(lines[0])
		if !ok {
			break
		}
		s.openHeading(rank, title)
		lines, strong = lines[1:], true
	}
	if len(lines) == 0 {
		return
	}

	// Title-like lines right above bullets head them: "Acme Corp — Backend
	// Engineer" and "2020–2023" make one heading.
	if b.tight {
		k := len(lines)
		for k > 0 && weakHeading(lines[k-1]) {
			k--
		}
		if k < len(lines) {
			if k > 0 {
				s.addText(strings.Join(lines[:k], " "))
			}
			s.openHeading(3, strings.Join(lines[k:], " · "))
			return
		}
	}

	// A paragraph of one to three title-like lines, standing alone, is a
	// heading too. If nothing comes under it, closeHeadings keeps it as a
	// line after all.
	if !strong && len(lines) <= 3 && every(lines, weakHeading) {
		s.openHeading(3, strings.Join(lines, " · "))
		return
	}
	s.addText(strings.Join(lines, " "))
}

// addText adds a bullet's or a paragraph's text as one line, or as several
// when it is longer than MaxLineWords.
func (s *splitter) addText(text string) {
	words := strings.Fields(cleanInline(text))
	if len(words) <= MaxLineWords {
		s.add(strings.Join(words, " "))
		return
	}
	// Pack whole sentences into lines of at most MaxLineWords.
	var cur []string
	flush := func() {
		if len(cur) > 0 {
			s.add(strings.Join(cur, " "))
			cur = nil
		}
	}
	for _, sentence := range sentences(words) {
		if len(cur)+len(sentence) <= MaxLineWords {
			cur = append(cur, sentence...)
			continue
		}
		flush()
		if len(sentence) <= MaxLineWords {
			cur = sentence
			continue
		}
		// One sentence longer than a line: the word-window chunker, with
		// windows of even size so the last one isn't a stray few words.
		windows := (len(sentence) + MaxLineWords - 1) / MaxLineWords
		size := (len(sentence) + windows - 1) / windows
		for _, c := range rag.Split(strings.Join(sentence, " "), rag.ChunkOptions{MaxWords: size}) {
			s.add(c.Text)
		}
	}
	flush()
}

// add appends one line under the current section. Text with no letters or
// digits (a stray "|" or "—") is not a line.
func (s *splitter) add(text string) {
	text = cleanInline(text)
	if strings.IndexFunc(text, func(r rune) bool { return unicode.IsLetter(r) || unicode.IsDigit(r) }) < 0 {
		return
	}
	s.lines = append(s.lines, Line{Section: s.section(), Text: text})
	if len(s.headings) > 0 {
		s.headings[len(s.headings)-1].lines++
	}
}

// ------------------------------------------------------------ text helpers

var (
	mdLink     = regexp.MustCompile(`\[([^\]]+)\]\([^)\s]+\)`)
	inlineMark = strings.NewReplacer("**", "", "__", "", "`", "")
)

// cleanInline drops Markdown's inline marks (bold, code, link targets) and
// collapses runs of spaces, so a line reads as plain text.
func cleanInline(s string) string {
	s = mdLink.ReplaceAllString(s, "$1")
	s = inlineMark.Replace(s)
	return strings.Join(strings.Fields(s), " ")
}

// Words ending in a full stop that don't end a sentence.
var abbreviations = map[string]bool{
	"e.g.": true, "i.e.": true, "etc.": true, "vs.": true, "approx.": true, "inc.": true,
	"ltd.": true, "co.": true, "corp.": true, "dr.": true, "mr.": true, "ms.": true,
	"mrs.": true, "jr.": true, "sr.": true, "st.": true, "no.": true,
}

// sentences splits words at sentence ends: a word ending in ".", "!" or "?"
// (perhaps inside a closing quote or bracket), followed by a capitalised word.
func sentences(words []string) [][]string {
	var out [][]string
	start := 0
	for i, w := range words {
		if i+1 < len(words) && endsSentence(w) && startsSentence(words[i+1]) {
			out = append(out, words[start:i+1])
			start = i + 1
		}
	}
	return append(out, words[start:])
}

func endsSentence(w string) bool {
	core := strings.TrimRight(w, `)"'”’`)
	if core == "" || abbreviations[strings.ToLower(core)] {
		return false
	}
	// An initial, as in "J. Smith".
	if utf8.RuneCountInString(core) == 2 && unicode.IsUpper([]rune(core)[0]) {
		return false
	}
	last, _ := utf8.DecodeLastRuneInString(core)
	return last == '.' || last == '!' || last == '?'
}

func startsSentence(w string) bool {
	return startsUpper(strings.TrimLeft(w, `("'“‘`))
}

func every(lines []string, f func(string) bool) bool {
	for _, l := range lines {
		if !f(l) {
			return false
		}
	}
	return true
}
