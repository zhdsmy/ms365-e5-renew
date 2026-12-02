package graph_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
)

func TestTokenSourceCachingAndRefresh(t *testing.T) {
	var calls atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := calls.Add(1)
		if r.Method != http.MethodPost {
			t.Errorf("method = %s, want POST", r.Method)
		}
		if r.URL.Path != "/organizations/oauth2/v2.0/token" {
			t.Errorf("path = %s", r.URL.Path)
		}
		if err := r.ParseForm(); err != nil {
			t.Fatalf("ParseForm: %v", err)
		}
		if got := r.Form.Get("grant_type"); got != "password" {
			t.Errorf("grant_type = %q, want password", got)
		}
		if got := r.Form.Get("username"); got != "admin@contoso.onmicrosoft.com" {
			t.Errorf("username = %q", got)
		}
		if got := r.Form.Get("password"); got != "super-secret" {
			t.Errorf("password = %q", got)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"access_token": "tok-" + string(rune('0'+n)),
			"expires_in":   3600,
		})
	}))
	defer srv.Close()

	now := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	ts := &graph.TokenSource{
		Creds: graph.Credentials{
			Mode:     graph.AuthPassword,
			Tenant:   "organizations",
			ClientID: "11111111-1111-1111-1111-111111111111",
			Username: "admin@contoso.onmicrosoft.com",
			Secret:   "super-secret",
		},
		HTTP:      srv.Client(),
		Authority: srv.URL,
		Now:       func() time.Time { return now },
	}

	tok1, err := ts.Token(context.Background())
	if err != nil {
		t.Fatalf("first Token: %v", err)
	}
	if tok1 != "tok-1" {
		t.Fatalf("tok1 = %q, want tok-1", tok1)
	}

	// 50 minutes later (10 min left > 5 min margin): cached.
	now = now.Add(50 * time.Minute)
	tok2, err := ts.Token(context.Background())
	if err != nil {
		t.Fatalf("second Token: %v", err)
	}
	if tok2 != "tok-1" || calls.Load() != 1 {
		t.Fatalf("expected cached token, got %q with %d calls", tok2, calls.Load())
	}

	// 56 minutes after issue (4 min left <= 5 min margin): refreshes.
	now = now.Add(6 * time.Minute)
	tok3, err := ts.Token(context.Background())
	if err != nil {
		t.Fatalf("third Token: %v", err)
	}
	if tok3 != "tok-2" || calls.Load() != 2 {
		t.Fatalf("expected refreshed token tok-2, got %q with %d calls", tok3, calls.Load())
	}

	// InvalidateIf with stale token does not drop tok-2.
	ts.InvalidateIf("tok-1")
	tok4, err := ts.Token(context.Background())
	if err != nil || tok4 != "tok-2" || calls.Load() != 2 {
		t.Fatalf("InvalidateIf stale token should keep cache: got %q err=%v calls=%d", tok4, err, calls.Load())
	}

	// InvalidateIf with current token drops cache.
	ts.InvalidateIf("tok-2")
	tok5, err := ts.Token(context.Background())
	if err != nil || tok5 != "tok-3" || calls.Load() != 3 {
		t.Fatalf("InvalidateIf current token should refresh: got %q err=%v calls=%d", tok5, err, calls.Load())
	}
}

func TestTokenSourceClientSecretAndAADSTS(t *testing.T) {
	tests := []struct {
		name     string
		status   int
		body     map[string]any
		wantAuth bool
		wantCode string
		wantSub  string
	}{
		{
			name:   "known AADSTS50126",
			status: 400,
			body: map[string]any{
				"error":             "invalid_grant",
				"error_description": "AADSTS50126: Invalid credentials",
				"error_codes":       []int{50126},
			},
			wantAuth: true,
			wantCode: "AADSTS50126",
			wantSub:  "Incorrect username or password",
		},
		{
			name:   "known AADSTS7000215",
			status: 401,
			body: map[string]any{
				"error":             "invalid_client",
				"error_description": "AADSTS7000215: Invalid client secret",
				"error_codes":       []int{7000215},
			},
			wantAuth: true,
			wantCode: "AADSTS7000215",
			wantSub:  "Incorrect client secret",
		},
		{
			name:   "known AADSTS50076 MFA",
			status: 400,
			body: map[string]any{
				"error":             "interaction_required",
				"error_description": "AADSTS50076: MFA required",
				"error_codes":       []int{50076},
			},
			wantAuth: true,
			wantCode: "AADSTS50076",
			wantSub:  "Multi-factor authentication",
		},
		{
			name:   "unknown permanent invalid_grant does not leak error_description",
			status: 400,
			body: map[string]any{
				"error":             "invalid_grant",
				"error_description": "AADSTS50020: User account 'alice@contoso.com' does not exist\r\nTrace ID: abc",
				"error_codes":       []int{50020},
			},
			wantAuth: true,
			wantCode: "AADSTS50020",
			wantSub:  "Sign-in failed (AADSTS50020)",
		},
		{
			name:   "unmapped non-permanent 400 does not leak error_description",
			status: 400,
			body: map[string]any{
				"error":             "some_other_error",
				"error_description": "sensitive user bob@contoso.com leaked here",
			},
			wantAuth: false,
		},
		{
			name:   "503 transient",
			status: 503,
			body: map[string]any{
				"error":             "temporarily_unavailable",
				"error_description": "service busy",
			},
			wantAuth: false,
		},
		{
			name:   "429 transient",
			status: 429,
			body: map[string]any{
				"error":             "temporarily_unavailable",
				"error_description": "throttled",
			},
			wantAuth: false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/contoso.onmicrosoft.com/oauth2/v2.0/token" {
					t.Errorf("unexpected path %s", r.URL.Path)
				}
				_ = r.ParseForm()
				if r.Form.Get("grant_type") != "client_credentials" {
					t.Errorf("grant_type = %q", r.Form.Get("grant_type"))
				}
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.status)
				_ = json.NewEncoder(w).Encode(tc.body)
			}))
			defer srv.Close()

			ts := &graph.TokenSource{
				Creds: graph.Credentials{
					Mode:     graph.AuthClientSecret,
					Tenant:   "contoso.onmicrosoft.com",
					ClientID: "11111111-1111-1111-1111-111111111111",
					Username: "op@contoso.onmicrosoft.com",
					Secret:   "client-secret-value",
				},
				HTTP:      srv.Client(),
				Authority: srv.URL,
			}
			_, err := ts.Token(context.Background())
			if err == nil {
				t.Fatal("expected error, got nil")
			}
			var ae *graph.AuthError
			isAuth := errors.As(err, &ae)
			if isAuth != tc.wantAuth {
				t.Fatalf("isAuth = %v (err=%v), want %v", isAuth, err, tc.wantAuth)
			}
			for _, forbidden := range []string{"alice@contoso.com", "bob@contoso.com", "User account", "sensitive user"} {
				if strings.Contains(err.Error(), forbidden) {
					t.Fatalf("raw error_description leaked in error: %v", err)
				}
			}
			if tc.wantAuth {
				if ae.Code != tc.wantCode {
					t.Errorf("Code = %q, want %q", ae.Code, tc.wantCode)
				}
				if !strings.Contains(ae.Reason, tc.wantSub) {
					t.Errorf("Reason = %q, want substring %q", ae.Reason, tc.wantSub)
				}
			}
		})
	}
}

func TestClientCall401RefreshOnce(t *testing.T) {
	var tokenCalls atomic.Int32
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := tokenCalls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"access_token": "tok-" + string(rune('0'+n)),
			"expires_in":   3600,
		})
	}))
	defer authSrv.Close()

	var graphCalls atomic.Int32
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		graphCalls.Add(1)
		if r.Header.Get("Authorization") == "Bearer tok-1" {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"code":"InvalidAuthenticationToken"}}`))
			return
		}
		if r.Header.Get("Authorization") != "Bearer tok-2" {
			t.Errorf("unexpected Authorization: %q", r.Header.Get("Authorization"))
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer graphSrv.Close()

	ts := &graph.TokenSource{
		Creds: graph.Credentials{
			Mode:     graph.AuthPassword,
			Tenant:   "organizations",
			ClientID: "11111111-1111-1111-1111-111111111111",
			Username: "u@example.com",
			Secret:   "pw",
		},
		HTTP:      authSrv.Client(),
		Authority: authSrv.URL,
	}
	client := &graph.Client{HTTP: graphSrv.Client(), Root: graphSrv.URL}
	ep := graph.Endpoint{Path: "/me", Method: "GET"}

	res := client.Call(context.Background(), ts, ep, "")
	if res.Outcome != graph.OK || res.Status != 200 {
		t.Fatalf("got %+v, want OK 200", res)
	}
	if tokenCalls.Load() != 2 || graphCalls.Load() != 2 {
		t.Fatalf("tokenCalls=%d graphCalls=%d, want 2 and 2", tokenCalls.Load(), graphCalls.Load())
	}

	// Persistent 401 should refresh at most once and return Rejected.
	always401 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"code":"InvalidAuthenticationToken"}}`))
	}))
	defer always401.Close()

	beforeTokens := tokenCalls.Load()
	client2 := &graph.Client{HTTP: always401.Client(), Root: always401.URL}
	res2 := client2.Call(context.Background(), ts, ep, "")
	if res2.Outcome != graph.Rejected || res2.Status != 401 || res2.Code != "InvalidAuthenticationToken" {
		t.Fatalf("got %+v, want Rejected 401", res2)
	}
	if tokenCalls.Load()-beforeTokens != 1 {
		t.Fatalf("expected exactly 1 token refresh, got %d", tokenCalls.Load()-beforeTokens)
	}
}

func TestClientCall429RetryAfter(t *testing.T) {
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	var attempts atomic.Int32
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := attempts.Add(1)
		if n <= 2 {
			w.Header().Set("Retry-After", "0")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error":{"code":"TooManyRequests"}}`))
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer graphSrv.Close()

	ts := &graph.TokenSource{
		Creds:     graph.Credentials{Mode: graph.AuthPassword, Tenant: "organizations", ClientID: "id", Username: "u@e", Secret: "s"},
		HTTP:      authSrv.Client(),
		Authority: authSrv.URL,
	}
	ep := graph.Endpoint{Path: "/users", Method: "GET", AppOnly: true}

	// Succeeds when retries allow 2 retries.
	client := &graph.Client{HTTP: graphSrv.Client(), Root: graphSrv.URL, MaxRetries: 2, MaxRetryWait: 50 * time.Millisecond}
	res := client.Call(context.Background(), ts, ep, "")
	if res.Outcome != graph.OK || res.Status != 200 || attempts.Load() != 3 {
		t.Fatalf("got %+v attempts=%d, want OK after 3 attempts", res, attempts.Load())
	}

	// Exhausted retries -> Transient with Retry-After respected (capped by MaxRetryWait).
	attempts.Store(0)
	always429 := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		attempts.Add(1)
		w.Header().Set("Retry-After", "60")
		w.WriteHeader(http.StatusTooManyRequests)
		_, _ = w.Write([]byte(`{"error":{"code":"activityLimitReached"}}`))
	}))
	defer always429.Close()

	clientShort := &graph.Client{HTTP: always429.Client(), Root: always429.URL, MaxRetries: 1, MaxRetryWait: 25 * time.Millisecond}
	start := time.Now()
	res2 := clientShort.Call(context.Background(), ts, ep, "")
	elapsed := time.Since(start)
	if res2.Outcome != graph.Transient || res2.Status != 429 || res2.Code != "activityLimitReached" {
		t.Fatalf("got %+v, want Transient 429", res2)
	}
	if attempts.Load() != 2 {
		t.Fatalf("attempts = %d, want 2", attempts.Load())
	}
	if elapsed < 20*time.Millisecond {
		t.Fatalf("expected wait >= 20ms, got %v", elapsed)
	}

	// Overflowing Retry-After values (e.g. 9223372037 overflows time.Duration*time.Second)
	// must be capped to MaxRetryWait rather than wrapping negative and bypassing sleep.
	for _, huge := range []string{"9223372037", "999999999999999999999999999"} {
		attempts.Store(0)
		hugeSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			attempts.Add(1)
			w.Header().Set("Retry-After", huge)
			w.WriteHeader(http.StatusTooManyRequests)
		}))
		clientHuge := &graph.Client{HTTP: hugeSrv.Client(), Root: hugeSrv.URL, MaxRetries: 1, MaxRetryWait: 25 * time.Millisecond}
		t0 := time.Now()
		resHuge := clientHuge.Call(context.Background(), ts, ep, "")
		dt := time.Since(t0)
		hugeSrv.Close()
		if resHuge.Outcome != graph.Transient || resHuge.Status != 429 || attempts.Load() != 2 {
			t.Fatalf("huge=%q got %+v attempts=%d", huge, resHuge, attempts.Load())
		}
		if dt < 20*time.Millisecond {
			t.Fatalf("huge=%q bypassed MaxRetryWait sleep: elapsed=%v", huge, dt)
		}
	}
}

func TestTokenSourceRefreshDeduplicatesPermanentAuthError(t *testing.T) {
	var authCalls atomic.Int32
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := authCalls.Add(1)
		if n == 1 {
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok-1", "expires_in": 3600})
			return
		}
		time.Sleep(15 * time.Millisecond)
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"error":       "invalid_grant",
			"error_codes": []int{50126},
		})
	}))
	defer authSrv.Close()

	ts := &graph.TokenSource{
		Creds:     graph.Credentials{Mode: graph.AuthPassword, Tenant: "organizations", ClientID: "id", Username: "u@e", Secret: "s"},
		HTTP:      authSrv.Client(),
		Authority: authSrv.URL,
	}
	tok, err := ts.Token(context.Background())
	if err != nil || tok != "tok-1" {
		t.Fatalf("initial Token: tok=%q err=%v", tok, err)
	}

	// 8 concurrent goroutines all hit 401 on tok-1 and call Refresh: only 1 Entra call must happen.
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := ts.Refresh(context.Background(), "tok-1")
			var ae *graph.AuthError
			if !errors.As(err, &ae) || ae.Code != "AADSTS50126" {
				t.Errorf("Refresh err = %v, want AADSTS50126", err)
			}
		}()
	}
	wg.Wait()

	// Subsequent Token call in the same round also short-circuits without hitting Entra.
	if _, err := ts.Token(context.Background()); err == nil {
		t.Fatal("expected sticky refresh error")
	}
	if got := authCalls.Load(); got != 2 {
		t.Fatalf("authCalls = %d, want 2 (1 initial + 1 single refresh failure)", got)
	}

	// ResetRefreshError allows the next round to attempt sign-in again.
	ts.ResetRefreshError()
	_, _ = ts.Token(context.Background())
	if got := authCalls.Load(); got != 3 {
		t.Fatalf("after ResetRefreshError authCalls = %d, want 3", got)
	}
}

func TestClientCall5xxTimeoutAndRewrite(t *testing.T) {
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	ts := &graph.TokenSource{
		Creds:     graph.Credentials{Mode: graph.AuthClientSecret, Tenant: "contoso.onmicrosoft.com", ClientID: "id", Username: "op@contoso.onmicrosoft.com", Secret: "s"},
		HTTP:      authSrv.Client(),
		Authority: authSrv.URL,
	}

	var gotPath, gotMethod, gotCT, gotBody string
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case strings.HasSuffix(r.URL.Path, "/slow"):
			time.Sleep(150 * time.Millisecond)
			w.WriteHeader(http.StatusOK)
		case strings.HasSuffix(r.URL.Path, "/fail504"):
			w.WriteHeader(http.StatusGatewayTimeout)
			_, _ = w.Write([]byte(`{"error":{"code":"UnknownError"}}`))
		case strings.HasSuffix(r.URL.Path, "/forbid"):
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"error":{"code":"Authorization_RequestDenied"}}`))
		default:
			gotPath = r.URL.Path
			gotMethod = r.Method
			gotCT = r.Header.Get("Content-Type")
			b, _ := io.ReadAll(r.Body)
			gotBody = string(b)
			w.WriteHeader(http.StatusCreated)
		}
	}))
	defer graphSrv.Close()

	client := &graph.Client{HTTP: graphSrv.Client(), Root: graphSrv.URL}

	// 504 -> Transient.
	r504 := client.Call(context.Background(), ts, graph.Endpoint{Path: "/fail504", Method: "GET"}, "")
	if r504.Outcome != graph.Transient || r504.Status != 504 || r504.Code != "UnknownError" {
		t.Fatalf("504 got %+v", r504)
	}

	// Timeout -> Transient with code "timeout".
	ctx, cancel := context.WithTimeout(context.Background(), 40*time.Millisecond)
	defer cancel()
	rTimeout := client.Call(ctx, ts, graph.Endpoint{Path: "/slow", Method: "GET"}, "")
	if rTimeout.Outcome != graph.Transient || rTimeout.Status != 0 || rTimeout.Code != "timeout" {
		t.Fatalf("timeout got %+v", rTimeout)
	}

	// 403 -> Rejected.
	r403 := client.Call(context.Background(), ts, graph.Endpoint{Path: "/forbid", Method: "GET"}, "")
	if r403.Outcome != graph.Rejected || r403.Status != 403 || r403.Code != "Authorization_RequestDenied" {
		t.Fatalf("403 got %+v", r403)
	}

	// App-only PUT rewrites /me/ -> /users/<appUser>/ while keeping canonical ep.Path.
	const uploadPath = "/me/drive/root:/probe/file.txt:/content"
	uploadEp := graph.Endpoint{Path: uploadPath, Method: "PUT", AppOnly: true}
	rPut := client.Call(context.Background(), ts, uploadEp, "op@contoso.onmicrosoft.com")
	if rPut.Outcome != graph.OK || rPut.Status != 201 {
		t.Fatalf("PUT got %+v", rPut)
	}
	if rPut.Path != uploadPath {
		t.Errorf("Result.Path = %q, want canonical %q", rPut.Path, uploadPath)
	}
	wantTarget := "/v1.0/users/op@contoso.onmicrosoft.com/drive/root:/probe/file.txt:/content"
	if gotPath != wantTarget || gotMethod != "PUT" || gotCT != "text/plain" || len(gotBody) < 20 {
		t.Errorf("PUT request got path=%q method=%q ct=%q bodyLen=%d", gotPath, gotMethod, gotCT, len(gotBody))
	}
}

func TestClientGetDecodesJSON(t *testing.T) {
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			t.Errorf("method = %s, want GET", r.Method)
		}
		switch r.URL.Path {
		case "/v1.0/ok":
			_, _ = w.Write([]byte(`{"value":[{"name":"a"}]}`))
		case "/v1.0/denied":
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"error":{"code":"Authorization_RequestDenied"}}`))
		default:
			_, _ = w.Write([]byte(`not json`))
		}
	}))
	defer graphSrv.Close()

	ts := &graph.TokenSource{
		Creds: graph.Credentials{
			Mode:     graph.AuthPassword,
			Tenant:   "organizations",
			ClientID: "11111111-1111-1111-1111-111111111111",
			Username: "u@example.com",
			Secret:   "pw",
		},
		HTTP:      authSrv.Client(),
		Authority: authSrv.URL,
	}
	client := &graph.Client{HTTP: graphSrv.Client(), Root: graphSrv.URL}
	type page struct {
		Value []struct {
			Name string `json:"name"`
		} `json:"value"`
	}

	var got page
	res, err := client.Get(context.Background(), ts, "/ok", &got)
	if err != nil || res.Outcome != graph.OK || res.Version != "v1.0" {
		t.Fatalf("Get /ok = %+v, %v", res, err)
	}
	if len(got.Value) != 1 || got.Value[0].Name != "a" {
		t.Fatalf("decoded %+v", got)
	}

	var denied page
	res, err = client.Get(context.Background(), ts, "/denied", &denied)
	if err != nil || res.Outcome != graph.Rejected || res.Status != 403 || res.Code != "Authorization_RequestDenied" {
		t.Fatalf("Get /denied = %+v, %v", res, err)
	}
	if denied.Value != nil {
		t.Fatalf("error body decoded into out: %+v", denied)
	}

	res, err = client.Get(context.Background(), ts, "/garbage", &got)
	if err == nil || res.Outcome != graph.OK {
		t.Fatalf("Get /garbage = %+v, %v; want OK with a decode error", res, err)
	}
}

func TestEndpointsAndPermissions(t *testing.T) {
	all := graph.Available(false)
	appOnly := graph.Available(true)
	if len(all) != len(graph.Endpoints) || len(appOnly) == 0 || len(appOnly) > len(all) {
		t.Fatalf("Available(false) = %d, Available(true) = %d, catalog = %d", len(all), len(appOnly), len(graph.Endpoints))
	}
	for _, e := range appOnly {
		if !e.AppOnly {
			t.Fatalf("Available(true) returned endpoint %d without app_only", e.ID)
		}
	}
	// Mutating returned slice must not mutate global Endpoints.
	orig := graph.Endpoints[0].Path
	all[0].Path = "/mutated"
	if graph.Endpoints[0].Path != orig {
		t.Fatal("Available(false) did not return a copy")
	}
	perms := graph.Permissions(false)
	if !slices.IsSorted(perms) || len(perms) == 0 {
		t.Fatalf("Permissions(false) = %v, want sorted and non-empty", perms)
	}
	for _, p := range graph.Permissions(true) {
		if !slices.Contains(perms, p) {
			t.Errorf("application permission %s is missing from the delegated list", p)
		}
	}
}

func TestExampleCatalog(t *testing.T) {
	raw, err := os.ReadFile("catalog.example.json")
	if err != nil {
		t.Fatal(err)
	}
	eps, err := graph.ParseCatalog(raw)
	if err != nil {
		t.Fatal(err)
	}
	if graph.CatalogSource == graph.CatalogExample && !reflect.DeepEqual(eps, graph.Endpoints) {
		t.Fatal("default build does not use catalog.example.json")
	}
}

func TestCatalogEncoding(t *testing.T) {
	raw := []byte(`[{"id":3,"path":"/me/hidden/path","method":"GET","app_only":true,"permission":"User.Read.All"}]`)
	blob, err := graph.EncodeCatalog(raw)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(blob, []byte("/me/hidden/path")) || bytes.Contains(blob, []byte("User.Read.All")) {
		t.Fatal("encoded catalog contains plain text")
	}
	got, err := graph.DecodeCatalog(blob)
	if err != nil || !bytes.Equal(got, raw) {
		t.Fatalf("DecodeCatalog = %q, %v", got, err)
	}
	if _, err := graph.DecodeCatalog(raw); err == nil {
		t.Fatal("DecodeCatalog accepted plain JSON")
	}

	for name, bad := range map[string]string{
		"empty":         `[]`,
		"unknown field": `[{"id":1,"path":"/a","method":"GET","app_only":true,"permission":"P","x":1}]`,
		"duplicate id":  `[{"id":1,"path":"/a","method":"GET","app_only":true,"permission":"P"},{"id":1,"path":"/b","method":"GET","permission":"P"}]`,
		"zero id":       `[{"id":0,"path":"/a","method":"GET","app_only":true,"permission":"P"}]`,
		"relative path": `[{"id":1,"path":"a","method":"GET","app_only":true,"permission":"P"}]`,
		"bad method":    `[{"id":1,"path":"/a","method":"POST","app_only":true,"permission":"P"}]`,
		"no permission": `[{"id":1,"path":"/a","method":"GET","app_only":true}]`,
		"no app_only":   `[{"id":1,"path":"/a","method":"GET","permission":"P"}]`,
	} {
		_, err := graph.EncodeCatalog([]byte(bad))
		if err == nil {
			t.Errorf("%s: EncodeCatalog accepted %s", name, bad)
		} else if strings.Contains(err.Error(), "/a") {
			t.Errorf("%s: error names the path: %v", name, err)
		}
	}
}
