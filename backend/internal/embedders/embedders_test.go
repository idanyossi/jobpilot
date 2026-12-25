package embedders_test

import (
	"strings"
	"testing"

	"github.com/idanyossi/jobpilot/backend/internal/embedders"
)

func TestEveryKnownNameBuildsAnEmbedder(t *testing.T) {
	for _, name := range embedders.Names {
		e, err := embedders.New(name, embedders.Deps{})
		if err != nil || e.Model() == "" {
			t.Errorf("%s: %v, %v", name, e, err)
		}
	}
}

func TestTheDefaultIsKnown(t *testing.T) {
	if _, err := embedders.New(embedders.Default, embedders.Deps{}); err != nil {
		t.Fatal(err)
	}
}

func TestAnUnknownNameSaysWhatIsKnown(t *testing.T) {
	_, err := embedders.New("opnai", embedders.Deps{})
	if err == nil || !strings.Contains(err.Error(), `"opnai"`) || !strings.Contains(err.Error(), "ollama, openai, fake") {
		t.Fatalf("err = %v", err)
	}
}
