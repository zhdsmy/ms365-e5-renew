//go:build !privatecatalog

package graph

import _ "embed"

const catalogSource = CatalogExample

// catalog.example.json is a small public catalog so the source builds and
// runs as is. Release images use a private catalog instead (see README).
//
//go:embed catalog.example.json
var exampleCatalog []byte

func catalogJSON() ([]byte, error) { return exampleCatalog, nil }
