package postings

import "testing"

func TestIsWebAddress(t *testing.T) {
	for link, want := range map[string]bool{
		"https://kettleby.example/jobs/42":        true,
		"http://kettleby.example":                 true,
		"HTTPS://KETTLEBY.example/a?b=c#d":        true,
		"https://[::1]:8080/x":                    true,
		"javascript:alert(1)":                     false,
		"JaVaScRiPt:alert(1)":                     false,
		"//kettleby.example/jobs":                 false,
		"https:kettleby.example":                  false,
		"https:///path":                           false,
		"mailto:hr@kettleby.example":              false,
		"https://kettleby.example/ a":             false,
		"https://kettleby.example/\x00":           false,
		"https://user@kettleby.example/":          false,
		"https://kettleby.example\\@evil.example": false,
		"": false,
	} {
		if got := IsWebAddress(link); got != want {
			t.Errorf("IsWebAddress(%q) = %v, want %v", link, got, want)
		}
	}
}
