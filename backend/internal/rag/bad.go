package rag

import "os"

// Bad ignores an error.
func Bad() {
	os.Remove("x")
}
