package matching

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"slices"
	"strings"

	"github.com/idanyossi/jobpilot/backend/internal/llm"
)

// FakeModel stands in for a language model in tests and CI, and on an instance
// that has none. It understands nothing: it takes a posting's bullets as its
// Requirements and compares their words with the lines' words. The same data
// always gets the same answer, and the answer follows from the texts.
type FakeModel struct{}

// FakeModelName is what the posting page looks for to say that a match isn't a
// real judgement.
const FakeModelName = "fake"

// Name implements llm.Model.
func (FakeModel) Name() string { return FakeModelName }

// Answer implements llm.Model.
func (FakeModel) Answer(ctx context.Context, _ int64, r llm.Request) (json.RawMessage, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	var data struct {
		Posting      *string            `json:"posting"`
		Requirements []judgeRequirement `json:"requirements"`
	}
	if json.Unmarshal(r.Data, &data) != nil {
		return nil, errors.New("fake model: the data isn't what matching sends")
	}
	if data.Posting != nil {
		return json.Marshal(map[string]any{"requirements": fakeRequirements(*data.Posting)})
	}
	verdicts := make([]map[string]any, len(data.Requirements))
	for i, req := range data.Requirements {
		verdicts[i] = fakeVerdict(req)
	}
	return json.Marshal(map[string]any{"verdicts": verdicts})
}

var (
	bullet = regexp.MustCompile(`^\s*(?:[-*•–·]|\d+[.)])\s+`)
	// Headings and sentences that make what follows, or what they say, optional.
	optional = regexp.MustCompile(`(?i)nice.to.have|bonus|\bplus\b|advantage|preferred|desirable`)
	// Headings whose bullets aren't about the person.
	aboutThem = regexp.MustCompile(`(?i)\boffer|benefit|perks|about (?:us|the company)|why (?:us|join)|what you.ll get|how to apply|equal opportunit`)
	// Sentences that ask for something, in a posting without bullets.
	asks = regexp.MustCompile(`(?i)\bmust\b|\brequire|\bexperience\b|\byears\b|you have|you know|knowledge of|looking for|proficien|fluent`)

	sentenceEnd = regexp.MustCompile(`[.!?]\s+|\n+`)
	word        = regexp.MustCompile(`[\p{L}\p{N}][\p{L}\p{N}+#]*`)
)

type fakeRequirement struct {
	Text     string `json:"text"`
	MustHave bool   `json:"must_have"`
}

func fakeRequirements(posting string) []fakeRequirement {
	out := []fakeRequirement{}
	add := func(text string, mustHave bool) {
		text = tidy(strings.TrimRight(strings.TrimSpace(text), ".;,!"), maxRequirementRunes)
		if text != "" && len(out) < maxRequirements {
			out = append(out, fakeRequirement{text, mustHave && !optional.MatchString(text)})
		}
	}
	heading := ""
	for line := range strings.SplitSeq(posting, "\n") {
		mark := bullet.FindString(line)
		switch {
		case mark != "" && !aboutThem.MatchString(heading):
			add(line[len(mark):], !optional.MatchString(heading))
		case mark == "" && strings.TrimSpace(line) != "":
			heading = line
		}
	}
	if len(out) == 0 {
		for _, sentence := range sentenceEnd.Split(posting, -1) {
			if asks.MatchString(sentence) && !aboutThem.MatchString(sentence) {
				add(sentence, true)
			}
		}
	}
	return out
}

// fakeVerdict compares a Requirement's words with its lines' words: shown when
// the lines have at least 60% of them, partly shown from 25%.
func fakeVerdict(req judgeRequirement) map[string]any {
	wanted := words(req.Text)
	var matched []string // as the Requirement writes them
	cited := []int{}
	for _, line := range req.Lines {
		has := words(line.Text)
		adds := false
		for _, w := range wanted {
			if !slices.Contains(matched, w.text) && slices.ContainsFunc(has, func(h plainWord) bool { return h.stem == w.stem }) {
				matched = append(matched, w.text)
				adds = true
			}
		}
		if adds {
			cited = append(cited, line.Number)
		}
	}
	verdict, reason := NotShown, ""
	switch share := float64(len(matched)) / float64(max(len(wanted), 1)); {
	case share >= 0.6:
		verdict = Shown
	case share >= 0.25:
		verdict = PartlyShown
	}
	if verdict == NotShown {
		cited = []int{}
	} else {
		reason = "Your experience mentions " + joinWords(matched)
	}
	return map[string]any{"requirement": req.Number, "verdict": verdict, "lines": cited, "reason": reason}
}

type plainWord struct{ text, stem string }

// Words that say nothing about what is asked.
var commonWords = strings.Fields(`a an the and or of in on at to for with from by as is are be will you your we our
	have has had this that it them their all any such other more than well very good great strong solid proven
	ability able experience experienced knowledge skills skill years year plus bonus nice must required
	preferred advantage working work using use used help including understanding familiarity hands`)

// words are a text's distinct meaningful words, with the endings that differ
// between "build", "builds" and "building" cut off.
func words(text string) []plainWord {
	var out []plainWord
	for _, w := range word.FindAllString(text, -1) {
		stem := strings.ToLower(w)
		if slices.Contains(commonWords, stem) || strings.Trim(stem, "0123456789+") == "" {
			continue
		}
		for _, ending := range []string{"ing", "ed", "s"} {
			if short := strings.TrimSuffix(stem, ending); len(short) >= 4 && short != stem {
				stem = short
				break
			}
		}
		if !slices.ContainsFunc(out, func(o plainWord) bool { return o.stem == stem }) {
			out = append(out, plainWord{w, stem})
		}
	}
	return out
}

// joinWords writes "Go", "Go and Kafka" or "Go, Kafka and Postgres".
func joinWords(w []string) string {
	if len(w) == 1 {
		return w[0]
	}
	return strings.Join(w[:len(w)-1], ", ") + " and " + w[len(w)-1]
}
