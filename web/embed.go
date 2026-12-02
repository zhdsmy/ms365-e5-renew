// Package web holds the built frontend. The frontend build (web/package.json
// "build" script) writes its output to web/dist.
package web

import "embed"

// Dist contains web/dist. It holds only .gitkeep until the frontend is built.
//
//go:embed all:dist
var Dist embed.FS
