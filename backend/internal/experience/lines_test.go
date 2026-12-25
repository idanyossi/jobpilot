package experience

import (
	"fmt"
	"strings"
	"testing"
)

// The resumes and write-ups below are made up, in the shapes people really
// paste: Markdown, plain text from a word processor, and prose.

const markdownResume = `# Noa Peretz

Backend developer in Haifa. [noa.example.com](https://noa.example.com)

## Experience

### Kettleby Freight — Senior Backend Engineer, 2023–present

- Cut checkout API latency from 900 ms to 180 ms with query indexes and a read-through cache.
- Led a team of 4 engineers through the move from a monolith to **six Go services**.
* Wrote the on-call runbook used by 30 engineers.

### Fernhollow Health — Backend Engineer, 2020–2023

- Built the appointment-reminder service in Go, sending 2M messages a month.
- Added ` + "`pgvector`" + ` search to the clinic directory.

## Skills

Go, PostgreSQL, Kafka, Docker, Kubernetes
`

func TestSplitLinesMarkdownResume(t *testing.T) {
	const (
		kettleby   = "Kettleby Freight — Senior Backend Engineer, 2023–present"
		fernhollow = "Fernhollow Health — Backend Engineer, 2020–2023"
	)
	expectLines(t, SplitLines(markdownResume), []Line{
		{"Noa Peretz", "Backend developer in Haifa. noa.example.com"},
		{kettleby, "Cut checkout API latency from 900 ms to 180 ms with query indexes and a read-through cache."},
		{kettleby, "Led a team of 4 engineers through the move from a monolith to six Go services."},
		{kettleby, "Wrote the on-call runbook used by 30 engineers."},
		{fernhollow, "Built the appointment-reminder service in Go, sending 2M messages a month."},
		{fernhollow, "Added pgvector search to the clinic directory."},
		{"Skills", "Go, PostgreSQL, Kafka, Docker, Kubernetes"},
	})
}

// Copied out of a word processor: ALL CAPS headings, a job title with its
// dates on the next line, "•" bullets that wrap with an indent, and Windows
// line endings.
const plainTextResume = "TAL ARBEL\r\n" +
	"Backend developer · tal.arbel@example.com · Tel Aviv\r\n" +
	"\r\n" +
	"WORK EXPERIENCE\r\n" +
	"\r\n" +
	"Pebblewick Games, Platform Engineer\r\n" +
	"March 2021 – present\r\n" +
	"• Designed the matchmaking queue that serves 40,000 players at peak,\r\n" +
	"  using Redis sorted sets.\r\n" +
	"• Mentored two junior engineers.\r\n" +
	"Brightwater Bank, Software Engineer Intern\r\n" +
	"• Automated the nightly reconciliation report.\r\n" +
	"\r\n" +
	"Volunteer Tutor, Code Club Jaffa\r\n" +
	"\r\n" +
	"EDUCATION\r\n" +
	"B.Sc. Computer Science, Tel Aviv University, 2021\r\n"

func TestSplitLinesPlainTextResume(t *testing.T) {
	const pebblewick = "Pebblewick Games, Platform Engineer · March 2021 – present"
	expectLines(t, SplitLines(plainTextResume), []Line{
		{"TAL ARBEL", "Backend developer · tal.arbel@example.com · Tel Aviv"},
		{pebblewick, "Designed the matchmaking queue that serves 40,000 players at peak, using Redis sorted sets."},
		{pebblewick, "Mentored two junior engineers."},
		{"Brightwater Bank, Software Engineer Intern", "Automated the nightly reconciliation report."},
		// A job with no bullets is still experience: it becomes a line of
		// the section above it.
		{"WORK EXPERIENCE", "Volunteer Tutor, Code Club Jaffa"},
		{"EDUCATION", "B.Sc. Computer Science, Tel Aviv University, 2021"},
	})
}

// A project write-up is prose: paragraphs under headings, some long.
const projectWriteUp = `Pantry Planner
==============

A meal-planning app for a food bank, built with three other volunteers.

What I built
------------

I wrote the scheduling service in Go. It assigns volunteers to shifts based on their availability and the expected number of visitors, which it predicts from the last eight weeks of visits. Before it, a coordinator spent about six hours a week on the schedule in a spreadsheet. After launch that dropped to under one hour, and no-shows fell by a third because volunteers got a reminder the evening before their shift. I also set up the CI pipeline and the Postgres backups.
`

func TestSplitLinesProjectWriteUpPacksSentences(t *testing.T) {
	got := SplitLines(projectWriteUp)
	expectLines(t, got, []Line{
		{"Pantry Planner", "A meal-planning app for a food bank, built with three other volunteers."},
		// 83 words: whole sentences, packed into lines of at most MaxLineWords.
		{"What I built", "I wrote the scheduling service in Go. It assigns volunteers to shifts based on their availability and the expected number of visitors, which it predicts from the last eight weeks of visits. Before it, a coordinator spent about six hours a week on the schedule in a spreadsheet."},
		{"What I built", "After launch that dropped to under one hour, and no-shows fell by a third because volunteers got a reminder the evening before their shift. I also set up the CI pipeline and the Postgres backups."},
	})
	for _, l := range got {
		if n := len(strings.Fields(l.Text)); n > MaxLineWords {
			t.Errorf("line has %d words, more than %d: %q", n, MaxLineWords, l.Text)
		}
	}
}

func TestSplitLinesFallsBackToWordWindowsForARunOnSentence(t *testing.T) {
	// 130 words with no sentence end: the word-window chunker cuts it into
	// three even lines (44, 44, 42), not two full ones and a stray ten words.
	words := make([]string, 130)
	for i := range words {
		words[i] = fmt.Sprintf("w%d", i)
	}
	got := SplitLines("## Notes\n\n" + strings.Join(words, " "))

	if len(got) != 3 {
		t.Fatalf("want 3 lines, got %d: %+v", len(got), got)
	}
	var rejoined []string
	for _, l := range got {
		n := len(strings.Fields(l.Text))
		if n < 42 || n > 44 {
			t.Errorf("want 42 to 44 words a line, got %d", n)
		}
		if l.Section != "Notes" {
			t.Errorf("section = %q, want Notes", l.Section)
		}
		rejoined = append(rejoined, l.Text)
	}
	// Nothing lost, nothing repeated.
	if strings.Join(rejoined, " ") != strings.Join(words, " ") {
		t.Fatal("the lines don't add up to the paragraph")
	}
}

func TestSplitLinesEdgeCases(t *testing.T) {
	cases := []struct {
		name string
		text string
		want []Line
	}{
		{"empty", "", nil},
		{"only blank lines and rules", "\n\n---\n\n   \n***\n", nil},
		{"one sentence, no heading", "Shipped a Go service.", []Line{{"", "Shipped a Go service."}}},
		{
			"lines before the first heading have no section",
			"Builds reliable backends.\n\n## Skills\n- Go",
			[]Line{{"", "Builds reliable backends."}, {"Skills", "Go"}},
		},
		{
			"numbered lists and a colon heading",
			"Highlights:\n1. Cut costs by 30%.\n2) Won the 2022 hackathon.",
			[]Line{{"Highlights", "Cut costs by 30%."}, {"Highlights", "Won the 2022 hackathon."}},
		},
		{
			"a bold-only line is a heading",
			"**Open source**\n- Maintainer of a Go linter.",
			[]Line{{"Open source", "Maintainer of a Go linter."}},
		},
		{
			"a wrapped bullet continues in lower case without an indent",
			"- Moved the billing jobs to a queue\nwith retries and alerts.",
			[]Line{{"", "Moved the billing jobs to a queue with retries and alerts."}},
		},
		{
			"a sentence is not a heading",
			"Led the payments team.\n\nAnother paragraph.",
			[]Line{{"", "Led the payments team."}, {"", "Another paragraph."}},
		},
		{
			"a heading with sub-headings is not a line itself",
			"# Projects\n## Pantry Planner\nA meal planner.",
			[]Line{{"Pantry Planner", "A meal planner."}},
		},
		{
			"closing hashes and a C# heading",
			"## Languages ##\n- C#\n\n### C#\n- .NET 8 services.",
			[]Line{{"Languages", "C#"}, {"C#", ".NET 8 services."}},
		},
		{
			"symbols alone are not lines",
			"## Links\n|\n\n—",
			[]Line{{"", "Links"}},
		},
		{
			"abbreviations don't end sentences",
			"- Used e.g. Go and Rust; reviewed code with Dr. Levi.",
			[]Line{{"", "Used e.g. Go and Rust; reviewed code with Dr. Levi."}},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			expectLines(t, SplitLines(tc.text), tc.want)
		})
	}
}

func TestSplitLinesIsStable(t *testing.T) {
	// The same text always gives the same lines, in the same order, so a
	// replaced document with unchanged text splits the same way.
	first := SplitLines(markdownResume)
	for range 5 {
		expectLines(t, SplitLines(markdownResume), first)
	}
}

func expectLines(t *testing.T, got, want []Line) {
	t.Helper()
	for i := range max(len(got), len(want)) {
		var g, w Line
		if i < len(got) {
			g = got[i]
		}
		if i < len(want) {
			w = want[i]
		}
		if g != w {
			t.Errorf("line %d:\n got  %+v\n want %+v", i, g, w)
		}
	}
}
