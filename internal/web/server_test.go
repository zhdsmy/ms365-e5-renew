package web_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/app"
	"github.com/zhdsmy/ms365-e5-renew/internal/config"
	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
	"github.com/zhdsmy/ms365-e5-renew/internal/web"
)

func TestFixtureRoundTrip(t *testing.T) {
	fixturesDir := filepath.Join("..", "..", "docs", "fixtures")
	entries, err := os.ReadDir(fixturesDir)
	if err != nil {
		t.Fatalf("ReadDir(%s): %v", fixturesDir, err)
	}

	targetFor := map[string]func() any{
		"health.json":               func() any { return &app.HealthResponse{} },
		"overview.json":             func() any { return &app.OverviewResponse{} },
		"account-main.json":         func() any { return &app.AccountDetailResponse{} },
		"account-backup.json":       func() any { return &app.AccountDetailResponse{} },
		"endpoints.json":            func() any { return &app.EndpointsResponse{} },
		"error-unauthorized.json":   func() any { return &app.ErrorResponse{} },
		"error-busy.json":           func() any { return &app.ErrorResponse{} },
		"error-sign-in-failed.json": func() any { return &app.ErrorResponse{} },
		"transit-key.json":          func() any { return &app.TransitKeyResponse{} },
		"notify.json":               func() any { return &app.NotifySettingsResponse{} },
		"notify-test.json":          func() any { return &app.NotifyTestResponse{} },
		"retention.json":            func() any { return &app.RetentionResponse{} },
		"subscriptions-main.json":   func() any { return &app.SubscriptionsResponse{} },
	}

	checked := 0
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		checked++
		factory, ok := targetFor[entry.Name()]
		if !ok {
			t.Fatalf("unmapped fixture file %q — add it to TestFixtureRoundTrip", entry.Name())
		}
		t.Run(entry.Name(), func(t *testing.T) {
			raw, err := os.ReadFile(filepath.Join(fixturesDir, entry.Name()))
			if err != nil {
				t.Fatal(err)
			}
			dst := factory()
			dec := json.NewDecoder(bytes.NewReader(raw))
			dec.DisallowUnknownFields()
			if err := dec.Decode(dst); err != nil {
				t.Fatalf("strict decode failed: %v", err)
			}
			if err := dec.Decode(&struct{}{}); err != io.EOF {
				t.Fatalf("unexpected trailing token: %v", err)
			}

			reencoded, err := json.Marshal(dst)
			if err != nil {
				t.Fatalf("re-encode failed: %v", err)
			}

			var wantVal, gotVal any
			if err := json.Unmarshal(raw, &wantVal); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal(reencoded, &gotVal); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(wantVal, gotVal) {
				t.Fatalf("semantic mismatch after round-trip:\nwant: %s\ngot:  %s", string(raw), string(reencoded))
			}
		})
	}
	if checked != len(targetFor) {
		t.Fatalf("checked %d fixtures, expected %d", checked, len(targetFor))
	}
}

func TestEndpointsMatchFixture(t *testing.T) {
	if graph.CatalogSource != graph.CatalogExample {
		t.Skip("docs/fixtures/endpoints.json describes the example catalog")
	}
	raw, err := os.ReadFile(filepath.Join("..", "..", "docs", "fixtures", "endpoints.json"))
	if err != nil {
		t.Fatal(err)
	}
	var want app.EndpointsResponse
	if err := json.Unmarshal(raw, &want); err != nil {
		t.Fatal(err)
	}
	got := app.AllEndpoints()
	if !reflect.DeepEqual(want, got) {
		t.Fatalf("app.AllEndpoints() differs from docs/fixtures/endpoints.json")
	}
}

func newTestServer(t *testing.T, adminToken string, distFS fstest.MapFS, graphHandler http.HandlerFunc) (*httptest.Server, *app.Service) {
	t.Helper()
	// The sign-in endpoint accepts any password except these two.
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.PostFormValue("password") {
		case "wrong-password":
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]any{"error": "invalid_grant", "error_codes": []int{50126}})
		case "unavailable":
			w.WriteHeader(http.StatusServiceUnavailable)
		default:
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
		}
	}))
	t.Cleanup(authSrv.Close)

	if graphHandler == nil {
		graphHandler = func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusOK)
		}
	}
	graphSrv := httptest.NewServer(graphHandler)
	t.Cleanup(graphSrv.Close)

	dbPath := filepath.Join(t.TempDir(), "ms365-e5-renew.db")
	cfgYAML := "listen: 127.0.0.1:8080\n" +
		"admin_token: " + adminToken + "\n" +
		"timezone: Asia/Shanghai\n" +
		"database: " + dbPath + "\n" +
		"encryption_key: test-encryption-key-0123456789abcdef\n"
	cfg, err := config.Parse([]byte(cfgYAML), "test.yaml")
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	svc, err := app.New(cfg, app.Options{
		Version:    "0.1.0",
		Commit:     "a1b2c3d",
		Logger:     slog.New(slog.NewTextHandler(io.Discard, nil)),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        func() time.Time { return now },
		Rand:       rand.New(rand.NewPCG(1, 2)),
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = svc.Shutdown()
		_ = svc.Close()
	})

	sealed, err := app.SealSecret(svc.TransitKey(), "main", "pw123456")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.AddAccount(context.Background(), app.AccountInput{
		Name: "main", Auth: "password", Username: "admin@contoso.onmicrosoft.com",
		ClientID: "11111111-1111-1111-1111-111111111111", Secret: &sealed,
	}); err != nil {
		t.Fatal(err)
	}

	h, err := web.NewHandler(svc, web.Options{
		AdminToken: adminToken,
		DistFS:     distFS,
		Logger:     slog.New(slog.NewTextHandler(io.Discard, nil)),
	})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv, svc
}

func assertSecurityHeaders(t *testing.T, resp *http.Response) {
	t.Helper()
	if got := resp.Header.Get("Content-Security-Policy"); got != web.CSPHeader {
		t.Errorf("CSP = %q, want %q", got, web.CSPHeader)
	}
	if got := resp.Header.Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("X-Content-Type-Options = %q", got)
	}
	if got := resp.Header.Get("Referrer-Policy"); got != "no-referrer" {
		t.Errorf("Referrer-Policy = %q", got)
	}
}

func TestAPIAuthErrors409AndBodyLimit(t *testing.T) {
	started := make(chan struct{}, 1)
	release := make(chan struct{})
	srv, svc := newTestServer(t, "secret-admin-token", fstest.MapFS{}, func(w http.ResponseWriter, r *http.Request) {
		select {
		case started <- struct{}{}:
		default:
		}
		<-release
		w.WriteHeader(http.StatusOK)
	})

	do := func(method, path, token, body string) *http.Response {
		var bodyReader io.Reader
		if body != "" {
			bodyReader = strings.NewReader(body)
		}
		req, err := http.NewRequest(method, srv.URL+path, bodyReader)
		if err != nil {
			t.Fatal(err)
		}
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		assertSecurityHeaders(t, resp)
		return resp
	}

	// 1. GET /api/health works without auth and reports auth_required: true.
	resp := do("GET", "/api/health", "", "")
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("/api/health status = %d", resp.StatusCode)
	}
	if ct := resp.Header.Get("Content-Type"); ct != "application/json; charset=utf-8" {
		t.Errorf("Content-Type = %q", ct)
	}
	var health app.HealthResponse
	_ = json.NewDecoder(resp.Body).Decode(&health)
	resp.Body.Close()
	if !health.OK || health.Version != "0.1.0" || health.Commit != "a1b2c3d" || !health.AuthRequired {
		t.Fatalf("unexpected health: %+v", health)
	}

	// 2. Protected routes reject missing and wrong tokens with 401 unauthorized / invalid_token.
	for tok, want := range map[string]struct{ code, msg string }{
		"":            {"unauthorized", "Admin token required"},
		"wrong-token": {"invalid_token", "Incorrect admin token"},
	} {
		r := do("GET", "/api/overview", tok, "")
		if r.StatusCode != http.StatusUnauthorized {
			t.Fatalf("tok=%q status = %d, want 401", tok, r.StatusCode)
		}
		var errResp app.ErrorResponse
		_ = json.NewDecoder(r.Body).Decode(&errResp)
		r.Body.Close()
		if errResp.Error != want.code || errResp.Message != want.msg {
			t.Fatalf("tok=%q unexpected 401 body: %+v", tok, errResp)
		}
	}

	// 3. Unknown account returns 404 account_not_found; unknown API path returns 404 not_found JSON (not SPA).
	for path, wantCode := range map[string]string{
		"/api/accounts/ghost": "account_not_found",
		"/api/does-not-exist": "not_found",
	} {
		r := do("GET", path, "secret-admin-token", "")
		if r.StatusCode != http.StatusNotFound {
			t.Fatalf("%s status = %d, want 404", path, r.StatusCode)
		}
		var errResp app.ErrorResponse
		_ = json.NewDecoder(r.Body).Decode(&errResp)
		r.Body.Close()
		if errResp.Error != wantCode {
			t.Fatalf("%s error = %+v, want %s", path, errResp, wantCode)
		}
	}

	// 4. Body over 4 KiB returns 400 body_too_large with limit param.
	hugeBody := `{"reason":"` + strings.Repeat("a", 5000) + `"}`
	r := do("POST", "/api/accounts/main/pause", "secret-admin-token", hugeBody)
	if r.StatusCode != http.StatusBadRequest {
		t.Fatalf("oversized body status = %d, want 400", r.StatusCode)
	}
	var badErr app.ErrorResponse
	_ = json.NewDecoder(r.Body).Decode(&badErr)
	r.Body.Close()
	if badErr.Error != "body_too_large" || badErr.Params["limit"] != float64(web.MaxBodyBytes) {
		t.Fatalf("oversized body err = %+v", badErr)
	}

	// Unknown JSON field on pause returns 400 invalid_json.
	r = do("POST", "/api/accounts/main/pause", "secret-admin-token", `{"extra":1}`)
	if r.StatusCode != http.StatusBadRequest {
		t.Fatalf("unknown field status = %d, want 400", r.StatusCode)
	}
	var unknownFieldErr app.ErrorResponse
	_ = json.NewDecoder(r.Body).Decode(&unknownFieldErr)
	r.Body.Close()
	if unknownFieldErr.Error != "invalid_json" {
		t.Fatalf("unknown field err = %+v", unknownFieldErr)
	}

	// 5. Pause -> 200; Run while paused -> 409 paused; Resume -> 200.
	r = do("POST", "/api/accounts/main/pause", "secret-admin-token", `{"reason":"临时维护"}`)
	if r.StatusCode != http.StatusOK {
		t.Fatalf("pause status = %d", r.StatusCode)
	}
	var sum app.AccountSummary
	_ = json.NewDecoder(r.Body).Decode(&sum)
	r.Body.Close()
	if sum.State != "paused" || sum.Pause == nil || sum.Pause.Code != "manual" || sum.Pause.Reason != "临时维护" || sum.Pause.AutoResumeAt != nil {
		t.Fatalf("unexpected pause summary: %+v", sum)
	}

	r = do("POST", "/api/accounts/main/run", "secret-admin-token", "")
	if r.StatusCode != http.StatusConflict {
		t.Fatalf("run while paused status = %d, want 409", r.StatusCode)
	}
	var pausedErr app.ErrorResponse
	_ = json.NewDecoder(r.Body).Decode(&pausedErr)
	r.Body.Close()
	if pausedErr.Error != "paused" {
		t.Fatalf("run while paused body = %+v", pausedErr)
	}

	r = do("POST", "/api/accounts/main/resume", "secret-admin-token", "")
	if r.StatusCode != http.StatusOK {
		t.Fatalf("resume status = %d", r.StatusCode)
	}
	r.Body.Close()

	// 6. Run -> 202; second Run while running -> 409 busy.
	r = do("POST", "/api/accounts/main/run", "secret-admin-token", "")
	if r.StatusCode != http.StatusAccepted {
		t.Fatalf("run status = %d, want 202", r.StatusCode)
	}
	r.Body.Close()
	<-started

	r = do("POST", "/api/accounts/main/run", "secret-admin-token", "")
	if r.StatusCode != http.StatusConflict {
		t.Fatalf("concurrent run status = %d, want 409", r.StatusCode)
	}
	var busyErr app.ErrorResponse
	_ = json.NewDecoder(r.Body).Decode(&busyErr)
	r.Body.Close()
	if busyErr.Error != "busy" {
		t.Fatalf("concurrent run body = %+v", busyErr)
	}

	close(release)
	svc.WaitRounds()

	// 7. GET /api/overview, /api/accounts/main, /api/endpoints return valid JSON with null for absent values.
	r = do("GET", "/api/overview", "secret-admin-token", "")
	if r.StatusCode != http.StatusOK {
		t.Fatalf("overview status = %d", r.StatusCode)
	}
	rawOverview, _ := io.ReadAll(r.Body)
	r.Body.Close()
	if !strings.Contains(string(rawOverview), `"commit":"a1b2c3d"`) {
		t.Errorf("overview JSON lacks the commit: %s", rawOverview)
	}
	if !strings.Contains(string(rawOverview), `"pause":null`) || !strings.Contains(string(rawOverview), `"token_error":null`) {
		t.Errorf("expected explicit null fields in overview JSON: %s", rawOverview)
	}

	r = do("GET", "/api/accounts/main", "secret-admin-token", "")
	if r.StatusCode != http.StatusOK {
		t.Fatalf("account detail status = %d", r.StatusCode)
	}
	r.Body.Close()

	r = do("GET", "/api/endpoints", "secret-admin-token", "")
	if r.StatusCode != http.StatusOK {
		t.Fatalf("endpoints status = %d", r.StatusCode)
	}
	var eps app.EndpointsResponse
	_ = json.NewDecoder(r.Body).Decode(&eps)
	r.Body.Close()
	if eps.Source != graph.CatalogSource || eps.Counts.Password != len(graph.Endpoints) || len(eps.Permissions.Password) == 0 {
		t.Fatalf("endpoints = %+v", eps)
	}
}

func TestSPAFallbackCachingAndUnbuiltPlaceholder(t *testing.T) {
	t.Run("built frontend", func(t *testing.T) {
		dist := fstest.MapFS{
			"index.html":           &fstest.MapFile{Data: []byte("<!doctype html><html><body>SPA</body></html>")},
			"assets/app-123456.js": &fstest.MapFile{Data: []byte("console.log('ok');")},
			".gitkeep":             &fstest.MapFile{Data: []byte("")},
			"manifest.webmanifest": &fstest.MapFile{Data: []byte(`{"name":"MS365 E5 Renew"}`)},
			"favicon.ico":          &fstest.MapFile{Data: []byte("\x00\x00\x01\x00\x01\x00")},
		}
		srv, _ := newTestServer(t, "tok", dist, nil)

		// "/" serves index.html with Cache-Control: no-cache (no auth required for UI).
		resp, err := srv.Client().Get(srv.URL + "/")
		if err != nil {
			t.Fatal(err)
		}
		assertSecurityHeaders(t, resp)
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != 200 || resp.Header.Get("Cache-Control") != "no-cache" || !strings.Contains(string(body), "SPA") {
			t.Fatalf("/ got status=%d cc=%q body=%q", resp.StatusCode, resp.Header.Get("Cache-Control"), string(body))
		}

		// "/assets/..." gets immutable cache.
		resp, err = srv.Client().Get(srv.URL + "/assets/app-123456.js")
		if err != nil {
			t.Fatal(err)
		}
		assertSecurityHeaders(t, resp)
		body, _ = io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != 200 || !strings.Contains(resp.Header.Get("Cache-Control"), "immutable") || !strings.Contains(string(body), "console.log") {
			t.Fatalf("/assets got status=%d cc=%q body=%q", resp.StatusCode, resp.Header.Get("Cache-Control"), string(body))
		}

		// Unknown non-/api/ path falls back to index.html with no-cache.
		resp, err = srv.Client().Get(srv.URL + "/accounts/main/details")
		if err != nil {
			t.Fatal(err)
		}
		assertSecurityHeaders(t, resp)
		body, _ = io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != 200 || resp.Header.Get("Cache-Control") != "no-cache" || !strings.Contains(string(body), "SPA") {
			t.Fatalf("SPA fallback got status=%d cc=%q body=%q", resp.StatusCode, resp.Header.Get("Cache-Control"), string(body))
		}

		// PWA files at the root are served with their own types and no-cache.
		// The .ico type comes from the system MIME table when it has one
		// (image/vnd.microsoft.icon in the Debian-based image), else from
		// content sniffing (image/x-icon).
		for file, wantTypes := range map[string][]string{
			"/manifest.webmanifest": {"application/manifest+json"},
			"/favicon.ico":          {"image/x-icon", "image/vnd.microsoft.icon"},
		} {
			resp, err = srv.Client().Get(srv.URL + file)
			if err != nil {
				t.Fatal(err)
			}
			resp.Body.Close()
			if resp.StatusCode != 200 || !slices.Contains(wantTypes, resp.Header.Get("Content-Type")) || resp.Header.Get("Cache-Control") != "no-cache" {
				t.Fatalf("%s got status=%d type=%q cc=%q", file, resp.StatusCode, resp.Header.Get("Content-Type"), resp.Header.Get("Cache-Control"))
			}
		}
	})

	t.Run("missing index.html returns plain text placeholder", func(t *testing.T) {
		dist := fstest.MapFS{
			".gitkeep": &fstest.MapFile{Data: []byte("")},
		}
		srv, _ := newTestServer(t, "", dist, nil)

		resp, err := srv.Client().Get(srv.URL + "/")
		if err != nil {
			t.Fatal(err)
		}
		assertSecurityHeaders(t, resp)
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != 200 || !strings.Contains(resp.Header.Get("Content-Type"), "text/plain") || !strings.Contains(string(body), "frontend not built") {
			t.Fatalf("placeholder got status=%d ct=%q body=%q", resp.StatusCode, resp.Header.Get("Content-Type"), string(body))
		}
	})
}

func TestMethodNotAllowedAndAllowHeaders(t *testing.T) {
	srv, _ := newTestServer(t, "tok", fstest.MapFS{
		"index.html": &fstest.MapFile{Data: []byte("<html></html>")},
	}, nil)

	cases := []struct {
		method    string
		path      string
		wantAllow string
		api       bool
	}{
		{"POST", "/api/health", "GET, HEAD", true},
		{"POST", "/api/overview", "GET", true},
		{"DELETE", "/api/endpoints", "GET", true},
		{"POST", "/api/accounts/main", "GET, PUT, DELETE", true},
		{"GET", "/api/accounts", "POST", true},
		{"POST", "/api/transit-key", "GET", true},
		{"GET", "/api/accounts/main/pause", "POST", true},
		{"GET", "/api/accounts/main/resume", "POST", true},
		{"GET", "/api/accounts/main/run", "POST", true},
		{"POST", "/api/accounts/main/subscriptions", "GET, PUT", true},
		{"POST", "/api/retention", "GET, PUT", true},
		{"POST", "/", "GET, HEAD", false},
	}

	for _, tc := range cases {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			req, err := http.NewRequest(tc.method, srv.URL+tc.path, nil)
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Authorization", "Bearer tok")
			resp, err := srv.Client().Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			assertSecurityHeaders(t, resp)

			if resp.StatusCode != http.StatusMethodNotAllowed {
				t.Fatalf("status = %d, want 405", resp.StatusCode)
			}
			if got := resp.Header.Get("Allow"); got != tc.wantAllow {
				t.Fatalf("Allow = %q, want %q", got, tc.wantAllow)
			}
			if tc.api {
				var errResp app.ErrorResponse
				if err := json.NewDecoder(resp.Body).Decode(&errResp); err != nil {
					t.Fatalf("decode error JSON: %v", err)
				}
				if errResp.Error != "method_not_allowed" {
					t.Fatalf("error code = %q, want method_not_allowed", errResp.Error)
				}
			}
		})
	}
}

func TestSubscriptionsRoute(t *testing.T) {
	srv, _ := newTestServer(t, "tok", fstest.MapFS{}, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1.0/directory/subscriptions" {
			t.Errorf("unexpected Graph path %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"value":[{"skuPartNumber":"DEVELOPERPACK_E5","status":"Warning","isTrial":false,"totalLicenses":25,"createdDateTime":"2024-04-30T08:12:34Z","nextLifecycleDateTime":"2026-12-31T00:00:00Z"}]}`))
	})
	do := func(method, path, body string) (*http.Response, app.SubscriptionsResponse) {
		req, err := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer tok")
		resp, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var out app.SubscriptionsResponse
		if resp.StatusCode == http.StatusOK {
			if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
				t.Fatal(err)
			}
		}
		return resp, out
	}
	const path = "/api/accounts/main/subscriptions"

	if resp, out := do(http.MethodGet, path, ""); resp.StatusCode != http.StatusOK || out.Enabled || out.CheckedAt != nil {
		t.Fatalf("GET while off = %d %+v", resp.StatusCode, out)
	}
	resp, out := do(http.MethodPut, path, `{"enabled":true}`)
	if resp.StatusCode != http.StatusOK || !out.Enabled || out.Error != nil || len(out.Subscriptions) != 1 || out.Subscriptions[0].Status != "Warning" {
		t.Fatalf("PUT enabled = %d %+v", resp.StatusCode, out)
	}
	if resp, out := do(http.MethodGet, path, ""); resp.StatusCode != http.StatusOK || !out.Enabled || len(out.Subscriptions) != 1 {
		t.Fatalf("GET while on = %d %+v", resp.StatusCode, out)
	}
	if resp, _ := do(http.MethodPut, path, `{}`); resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("PUT without enabled = %d, want 400", resp.StatusCode)
	}
	if resp, _ := do(http.MethodGet, "/api/accounts/nope/subscriptions", ""); resp.StatusCode != http.StatusNotFound {
		t.Fatalf("unknown account status = %d, want 404", resp.StatusCode)
	}
}

type chunkedOnlyReader struct{ r io.Reader }

func (c chunkedOnlyReader) Read(p []byte) (int, error) { return c.r.Read(p) }

func TestChunkedBodyLimitExact4096And4097(t *testing.T) {
	srv, _ := newTestServer(t, "tok", fstest.MapFS{}, nil)

	// Wrap the server handler with an assertion wrapper on a second httptest.Server,
	// or verify directly via req.ContentLength = -1 (Go Transport sends Transfer-Encoding: chunked).
	sendChunked := func(path, payload string) *http.Response {
		req, err := http.NewRequest(http.MethodPost, srv.URL+path, chunkedOnlyReader{strings.NewReader(payload)})
		if err != nil {
			t.Fatal(err)
		}
		// Force Transfer-Encoding: chunked so server receives r.ContentLength == -1
		// and must enforce the limit through http.MaxBytesReader.
		req.ContentLength = -1
		req.Header.Set("Authorization", "Bearer tok")
		resp, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		assertSecurityHeaders(t, resp)
		return resp
	}

	const prefix = `{"reason":"`
	const suffix = `"}`

	// Exact 4096 bytes -> 200 OK.
	body4096 := prefix + strings.Repeat("a", web.MaxBodyBytes-len(prefix)-len(suffix)) + suffix
	if len(body4096) != 4096 {
		t.Fatalf("body4096 len = %d", len(body4096))
	}
	resp := sendChunked("/api/accounts/main/pause", body4096)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("chunked 4096 bytes status = %d, want 200", resp.StatusCode)
	}

	// Exact 4097 bytes -> 400 body_too_large via MaxBytesReader.
	body4097 := prefix + strings.Repeat("a", web.MaxBodyBytes+1-len(prefix)-len(suffix)) + suffix
	if len(body4097) != 4097 {
		t.Fatalf("body4097 len = %d", len(body4097))
	}
	for _, p := range []string{"/api/accounts/main/pause", "/api/accounts/main/resume", "/api/accounts/main/run"} {
		r := sendChunked(p, body4097)
		var errResp app.ErrorResponse
		_ = json.NewDecoder(r.Body).Decode(&errResp)
		r.Body.Close()
		if r.StatusCode != http.StatusBadRequest || errResp.Error != "body_too_large" {
			t.Fatalf("chunked 4097 bytes on %s got status=%d err=%+v, want 400 body_too_large", p, r.StatusCode, errResp)
		}
	}
}

func TestNotifyAPI(t *testing.T) {
	var barkEvents []map[string]string // Bark payloads, plus the request path
	bark := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var ev map[string]string
		_ = json.NewDecoder(r.Body).Decode(&ev)
		ev["path"] = r.URL.Path
		barkEvents = append(barkEvents, ev)
		w.WriteHeader(http.StatusOK)
	}))
	defer bark.Close()

	srv, _ := newTestServer(t, "tok", fstest.MapFS{}, nil)
	do := func(method, path, body string) (int, string) {
		t.Helper()
		req, err := http.NewRequest(method, srv.URL+path, strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer tok")
		resp, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		raw, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(raw)
	}

	status, body := do("GET", "/api/notify", "")
	if status != http.StatusOK || !strings.Contains(body, `"source":"config"`) || !strings.Contains(body, `"locale":"en"`) || !strings.Contains(body, `"mode":"inherit"`) {
		t.Fatalf("GET /api/notify = %d %s", status, body)
	}

	for bad, wantCode := range map[string]string{
		`{"bark_url":"ftp://x/y"}`:                                   "invalid_bark_url",
		`{"locale":"fr"}`:                                            "invalid_notify_locale",
		`{"nope":1}`:                                                 "invalid_json",
		`{"events":{"paused":"yes"}}`:                                "invalid_json",
		`{"telegram_bot_token":"not-a-token"}`:                       "invalid_telegram_token",
		`{"telegram_chat_id":"no spaces"}`:                           "invalid_telegram_chat_id",
		`{"telegram_api_url":"ftp://x/y"}`:                           "invalid_telegram_api_url",
		`{"telegram_bot_token":"123456:ABCdefGHIjklMNOpqrSTUvwxYZ"}`: "telegram_incomplete",
	} {
		if status, body := do("PUT", "/api/notify", bad); status != http.StatusBadRequest || !strings.Contains(body, `"`+wantCode+`"`) {
			t.Fatalf("PUT %s = %d %s (want %s)", bad, status, body, wantCode)
		}
	}

	update := `{"locale":"ja","bark_url":"` + bark.URL + `/SECRET_BARK_KEY","events":{"paused":true,"resumed":false,"resume_failed":true}}`
	status, body = do("PUT", "/api/notify", update)
	if status != http.StatusOK || !strings.Contains(body, `"source":"saved"`) ||
		!strings.Contains(body, `"locale":"ja"`) ||
		!strings.Contains(body, `"bark":{"set":true`) || strings.Contains(body, "SECRET_BARK_KEY") {
		t.Fatalf("PUT /api/notify = %d %s", status, body)
	}

	status, body = do("POST", "/api/notify/test", "")
	if status != http.StatusOK || body != `{"results":[{"channel":"bark","ok":true,"status":200,"error":"","detail":""}]}`+"\n" {
		t.Fatalf("POST /api/notify/test = %d %s", status, body)
	}
	if len(barkEvents) != 1 || barkEvents[0]["path"] != "/SECRET_BARK_KEY" || barkEvents[0]["title"] != "ms365-e5-renew: グローバル テスト通知" ||
		!strings.HasPrefix(barkEvents[0]["body"], "イベント: test\nアカウント: グローバル\n理由: これはテスト通知です\n") {
		t.Fatalf("bark events = %v", barkEvents)
	}

	// A test with unsaved edits uses them once and saves nothing.
	_, before := do("GET", "/api/notify", "")
	status, body = do("POST", "/api/notify/test", `{"channel":"bark","bark_url":"`+bark.URL+`/draft"}`)
	if status != http.StatusOK || !strings.Contains(body, `"ok":true`) || len(barkEvents) != 2 ||
		barkEvents[1]["path"] != "/draft" || !strings.Contains(barkEvents[1]["title"], "グローバル") {
		t.Fatalf("POST /api/notify/test with edits = %d %s, events %v", status, body, barkEvents)
	}
	if _, after := do("GET", "/api/notify", ""); after != before {
		t.Fatalf("a test changed the saved settings:\n%s\n%s", before, after)
	}
	if status, body := do("POST", "/api/notify/test", `{"bark_url":"ftp://x/y"}`); status != http.StatusBadRequest || !strings.Contains(body, `"invalid_bark_url"`) {
		t.Fatalf("test with a bad draft URL = %d %s", status, body)
	}
	if status, body := do("POST", "/api/notify/test", `{"channel":"email"}`); status != http.StatusBadRequest || !strings.Contains(body, `"invalid_notify_channel"`) {
		t.Fatalf("test with an unknown channel = %d %s", status, body)
	}

	// Per-account notify must not accept locale.
	if status, body := do("PUT", "/api/accounts/main/notify", `{"mode":"inherit","locale":"en"}`); status != http.StatusBadRequest || !strings.Contains(body, `"invalid_json"`) {
		t.Fatalf("PUT account notify with locale = %d %s", status, body)
	}

	if status, body := do("PUT", "/api/accounts/main/notify", `{"mode":"off"}`); status != http.StatusOK || !strings.Contains(body, `"mode":"off"`) {
		t.Fatalf("PUT account notify = %d %s", status, body)
	}
	if status, body := do("POST", "/api/notify/test", `{"account":"main"}`); status != http.StatusBadRequest || !strings.Contains(body, `"notify_disabled"`) {
		t.Fatalf("test for an off account = %d %s", status, body)
	}
	if status, _ := do("PUT", "/api/accounts/nope/notify", `{"mode":"off"}`); status != http.StatusNotFound {
		t.Fatalf("unknown account status = %d", status)
	}
	if status, body := do("PUT", "/api/accounts/main/notify", `{"mode":"loud"}`); status != http.StatusBadRequest || !strings.Contains(body, `"invalid_notify_mode"`) {
		t.Fatalf("bad mode status = %d %s", status, body)
	}

	for path, allow := range map[string]string{"/api/notify": "GET, PUT", "/api/notify/test": "POST", "/api/accounts/main/notify": "PUT"} {
		req, _ := http.NewRequest("DELETE", srv.URL+path, nil)
		req.Header.Set("Authorization", "Bearer tok")
		resp, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusMethodNotAllowed || resp.Header.Get("Allow") != allow {
			t.Errorf("DELETE %s = %d Allow %q", path, resp.StatusCode, resp.Header.Get("Allow"))
		}
	}

	req, _ := http.NewRequest("GET", srv.URL+"/api/notify", nil)
	resp, err := srv.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("GET /api/notify without token = %d", resp.StatusCode)
	}
}

func TestRetentionAPI(t *testing.T) {
	srv, _ := newTestServer(t, "tok", fstest.MapFS{}, nil)
	do := func(method, body string) (int, string) {
		t.Helper()
		req, err := http.NewRequest(method, srv.URL+"/api/retention", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer tok")
		resp, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		raw, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, string(raw)
	}

	fixture, err := os.ReadFile(filepath.Join("..", "..", "docs", "fixtures", "retention.json"))
	if err != nil {
		t.Fatal(err)
	}
	var want, got any
	status, body := do("GET", "")
	if err := errors.Join(json.Unmarshal(fixture, &want), json.Unmarshal([]byte(body), &got)); err != nil || status != http.StatusOK || !reflect.DeepEqual(want, got) {
		t.Fatalf("GET /api/retention = %d %s (err %v)", status, body, err)
	}

	for bad, wantCode := range map[string]string{
		`{}`:              "no_changes",
		`{"rounds":9}`:    "invalid_retention_rounds",
		`{"days":366}`:    "invalid_retention_days",
		`{"rounds":"50"}`: "invalid_json",
		`{"keep":1}`:      "invalid_json",
	} {
		if status, body := do("PUT", bad); status != http.StatusBadRequest || !strings.Contains(body, `"`+wantCode+`"`) {
			t.Fatalf("PUT %s = %d %s (want %s)", bad, status, body, wantCode)
		}
	}
	if status, body := do("PUT", `{"rounds":9}`); !strings.Contains(body, `"params":{"max":500,"min":10}`) {
		t.Fatalf("PUT rounds=9 params = %d %s", status, body)
	}
	if status, body := do("PUT", `{"rounds":120,"days":30}`); status != http.StatusOK || !strings.Contains(body, `"rounds":120,"days":30,`) {
		t.Fatalf("PUT /api/retention = %d %s", status, body)
	}
	if status, body := do("GET", ""); status != http.StatusOK || !strings.Contains(body, `"rounds":120,"days":30,`) {
		t.Fatalf("GET after PUT = %d %s", status, body)
	}
}

func TestAccountRoutes(t *testing.T) {
	srv, _ := newTestServer(t, "tok", fstest.MapFS{}, nil)
	do := func(method, path string, body any) (int, []byte) {
		t.Helper()
		var rd io.Reader
		if body != nil {
			raw, err := json.Marshal(body)
			if err != nil {
				t.Fatal(err)
			}
			rd = bytes.NewReader(raw)
		}
		req, err := http.NewRequest(method, srv.URL+path, rd)
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer tok")
		resp, err := srv.Client().Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		out, _ := io.ReadAll(resp.Body)
		if strings.Contains(string(out), "pw-") || strings.Contains(string(out), "wrong-password") {
			t.Fatalf("%s %s response contains a password: %s", method, path, out)
		}
		return resp.StatusCode, out
	}
	wantError := func(status int, body []byte, wantStatus int, wantCode, wantMsg string) {
		t.Helper()
		var e app.ErrorResponse
		_ = json.Unmarshal(body, &e)
		if status != wantStatus || e.Error != wantCode || (wantMsg != "" && e.Message != wantMsg) {
			t.Fatalf("got %d %s, want %d %s %q", status, body, wantStatus, wantCode, wantMsg)
		}
	}

	status, body := do("GET", "/api/transit-key", nil)
	var key app.TransitKeyResponse
	if err := json.Unmarshal(body, &key); status != 200 || err != nil || key.Kid == "" {
		t.Fatalf("transit key: %d %s", status, body)
	}
	input := func(name, password string) app.AccountInput {
		sealed, err := app.SealSecret(key, name, password)
		if err != nil {
			t.Fatal(err)
		}
		return app.AccountInput{
			Name: name, Auth: "password", Username: "renew@contoso.onmicrosoft.com",
			ClientID: "11111111-2222-3333-4444-555555555555", Secret: &sealed,
		}
	}

	status, body = do("POST", "/api/accounts", input("second", "pw-second"))
	var sum app.AccountSummary
	if err := json.Unmarshal(body, &sum); status != http.StatusCreated || err != nil || sum.Name != "second" || sum.State != "idle" {
		t.Fatalf("add: %d %s", status, body)
	}
	status, body = do("POST", "/api/accounts", input("second", "pw-second"))
	wantError(status, body, 400, "account_exists", "An account with this name already exists")
	status, body = do("POST", "/api/accounts", input("third", "wrong-password"))
	wantError(status, body, 422, "sign_in_failed", "AADSTS50126: Incorrect username or password")
	var signInErrResp app.ErrorResponse
	_ = json.Unmarshal(body, &signInErrResp)
	if signInErrResp.Params["code"] != "AADSTS50126" {
		t.Fatalf("sign_in_failed params = %+v", signInErrResp.Params)
	}
	status, body = do("POST", "/api/accounts", input("third", "unavailable"))
	wantError(status, body, 502, "sign_in_failed", "")
	stale := input("third", "pw-third")
	stale.Secret.Kid = "AAAAAAAAAAAA"
	status, body = do("POST", "/api/accounts", stale)
	wantError(status, body, 409, "transit_key_changed", "")
	status, body = do("POST", "/api/accounts", map[string]any{"name": "third", "extra": 1})
	wantError(status, body, 400, "invalid_json", "")

	status, body = do("PUT", "/api/accounts/second", map[string]any{})
	wantError(status, body, 400, "no_changes", "No fields to update")
	status, body = do("PUT", "/api/accounts/second", map[string]any{"tenant": "contoso.onmicrosoft.com"})
	if status != 200 {
		t.Fatalf("update: %d %s", status, body)
	}
	status, body = do("PUT", "/api/accounts/nope", map[string]any{"tenant": ""})
	wantError(status, body, 404, "account_not_found", "")

	status, body = do("DELETE", "/api/accounts/second", nil)
	if status != http.StatusNoContent || len(body) != 0 {
		t.Fatalf("delete: %d %q", status, body)
	}
	status, body = do("DELETE", "/api/accounts/second", nil)
	wantError(status, body, 404, "account_not_found", "")
	status, body = do("GET", "/api/overview", nil)
	var ov app.OverviewResponse
	if err := json.Unmarshal(body, &ov); status != 200 || err != nil || len(ov.Accounts) != 1 || ov.Accounts[0].Name != "main" {
		t.Fatalf("overview after delete: %d %s", status, body)
	}
}
