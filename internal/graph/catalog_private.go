//go:build privatecatalog

package graph

import _ "embed"

const catalogSource = CatalogPrivate

// catalog.private.bin is written by `go run ./cmd/catalogenc` from a catalog
// JSON kept outside the repository. It is git-ignored.
//
//go:embed catalog.private.bin
var privateCatalog []byte

func catalogJSON() ([]byte, error) { return DecodeCatalog(privateCatalog) }
