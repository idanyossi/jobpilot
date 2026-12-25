package models_test

import (
	"strings"
	"testing"

	"github.com/idanyossi/jobpilot/backend/internal/models"
)

func TestEveryNameGivesAModelAndAnUnknownOneListsThem(t *testing.T) {
	for _, name := range models.Names {
		if m, err := models.New(name); err != nil || m.Name() == "" {
			t.Errorf("%s: %v, %v", name, m, err)
		}
	}
	if _, err := models.New(models.Default); err != nil {
		t.Errorf("default: %v", err)
	}
	_, err := models.New("gpt")
	if err == nil || !strings.Contains(err.Error(), "JOBPILOT_MATCHER") || !strings.Contains(err.Error(), models.Fake) {
		t.Errorf("unknown name: err = %v", err)
	}
}
