// Command catalogenc reads a JSON endpoint catalog on stdin, checks it and
// writes the encoded form that a privatecatalog build embeds:
//
//	go run ./cmd/catalogenc < catalog.json > internal/graph/catalog.private.bin
//	go build -tags privatecatalog ./cmd/ms365-e5-renew
//
// The format is that of internal/graph/catalog.example.json.
package main

import (
	"fmt"
	"io"
	"os"

	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
)

func main() {
	raw, err := io.ReadAll(os.Stdin)
	if err == nil {
		raw, err = graph.EncodeCatalog(raw)
	}
	if err == nil {
		_, err = os.Stdout.Write(raw)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "catalogenc:", err)
		os.Exit(1)
	}
}
