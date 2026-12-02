//go:build privatecatalog

package graph_test

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
)

var updateREADME = flag.Bool("update-readme", false, "regenerate the permission sections in README.md and README.zh-CN.md")

const (
	permStart = "<!-- BEGIN:PERMISSIONS -->"
	permEnd   = "<!-- END:PERMISSIONS -->"
)

// permissionLines holds the two summary lines per README; each takes the
// endpoint count, the permission count and the permission list.
var permissionLines = map[string][2]string{
	"README.md": {
		"- **Delegated (`auth: password`, %d endpoints, %d permissions)**: %s\n",
		"- **Application (`auth: client_secret`, %d endpoints, %d permissions)**: %s\n",
	},
	"README.zh-CN.md": {
		"- **委托权限（`auth: password`，%d 个端点，%d 项权限）**：%s\n",
		"- **应用程序权限（`auth: client_secret`，%d 个端点，%d 项权限）**：%s\n",
	},
}

func renderPermissions(lines [2]string) string {
	var sb strings.Builder
	for i, appOnly := range []bool{false, true} {
		perms := graph.Permissions(appOnly)
		quoted := make([]string, len(perms))
		for j, p := range perms {
			quoted[j] = "`" + p + "`"
		}
		fmt.Fprintf(&sb, lines[i], len(graph.Available(appOnly)), len(perms), strings.Join(quoted, ", "))
	}
	return sb.String()
}

func replaceSection(content, startMarker, endMarker, body string) (string, error) {
	si := strings.Index(content, startMarker)
	ei := strings.Index(content, endMarker)
	if si < 0 || ei < 0 || ei < si {
		return "", fmt.Errorf("missing markers %s .. %s", startMarker, endMarker)
	}
	return content[:si+len(startMarker)] + "\n" + body + content[ei:], nil
}

// TestREADMESync checks that the permission summaries in both READMEs match
// the private catalog. Run `go generate ./internal/graph` to update them.
func TestREADMESync(t *testing.T) {
	for name, lines := range permissionLines {
		path := filepath.Join("..", "..", name)
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", name, err)
		}
		updated, err := replaceSection(string(raw), permStart, permEnd, renderPermissions(lines))
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if *updateREADME {
			if err := os.WriteFile(path, []byte(updated), 0o644); err != nil {
				t.Fatalf("write %s: %v", name, err)
			}
			continue
		}
		if updated != string(raw) {
			t.Errorf("%s permission summary is out of sync with the private catalog; run `go generate ./internal/graph`", name)
		}
	}
}
