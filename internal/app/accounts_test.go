package app_test

import (
	"context"
	"encoding/json"
	"errors"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/app"
	"github.com/zhdsmy/ms365-e5-renew/internal/config"
	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
)

const (
	goodPassword = "good password "
	testClientID = "11111111-2222-3333-4444-555555555555"
)

// fakeAuthority accepts goodPassword and the client secret "good-secret",
// and rejects anything else like Microsoft does. It records token paths.
type fakeAuthority struct {
	*httptest.Server
	mu    sync.Mutex
	paths []string
}

func newFakeAuthority(t *testing.T) *fakeAuthority {
	t.Helper()
	fa := &fakeAuthority{}
	fa.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		fa.mu.Lock()
		fa.paths = append(fa.paths, r.URL.Path)
		fa.mu.Unlock()
		if r.PostForm.Get("password") == goodPassword || r.PostForm.Get("client_secret") == "good-secret" {
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
			return
		}
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "invalid_grant", "error_codes": []int{50126}})
	}))
	t.Cleanup(fa.Close)
	return fa
}

func (fa *fakeAuthority) lastPath() string {
	fa.mu.Lock()
	defer fa.mu.Unlock()
	if len(fa.paths) == 0 {
		return ""
	}
	return fa.paths[len(fa.paths)-1]
}

func newAccountsService(t *testing.T, cfg *config.Config, opts app.Options) *app.Service {
	t.Helper()
	opts.Logger = discardLogger()
	if opts.Rand == nil {
		opts.Rand = rand.New(rand.NewPCG(7, 8))
	}
	svc, err := app.New(cfg, opts)
	if err != nil {
		t.Fatalf("app.New: %v", err)
	}
	t.Cleanup(func() {
		_ = svc.Shutdown()
		_ = svc.Close()
	})
	return svc
}

// accountRows fails the test unless the database rows of account name are
// exactly want (table -> count; missing tables want 0).
func accountRows(t *testing.T, cfg *config.Config, name string, want map[string]int) {
	t.Helper()
	got, err := app.AccountRowCounts(cfg, name)
	if err != nil {
		t.Fatalf("AccountRowCounts: %v", err)
	}
	for table, n := range got {
		if n != want[table] {
			t.Fatalf("rows of %q: %v, want %v", name, got, want)
		}
	}
}

func seal(t *testing.T, svc *app.Service, name, secret string) *app.SealedSecret {
	t.Helper()
	s, err := app.SealSecret(svc.TransitKey(), name, secret)
	if err != nil {
		t.Fatalf("SealSecret: %v", err)
	}
	return &s
}

func TestAddUpdateDeleteAccount(t *testing.T) {
	fa := newFakeAuthority(t)
	cfg := makeEmptyTestConfig(t, "UTC")
	clk := newFakeClock(time.Date(2026, 12, 1, 8, 0, 0, 0, time.UTC))
	opts := app.Options{Authority: fa.URL, Now: clk.Now}
	svc := newAccountsService(t, cfg, opts)
	ctx := context.Background()

	if n := len(svc.Overview().Accounts); n != 0 {
		t.Fatalf("accounts at start = %d, want 0", n)
	}
	key := svc.TransitKey()
	if len(key.Kid) != 12 || len(key.PublicKey) != 87 {
		t.Fatalf("transit key = %+v", key)
	}

	input := app.AccountInput{
		Name: "main", Auth: "password", Username: " renew@contoso.onmicrosoft.com ",
		ClientID: testClientID, Secret: seal(t, svc, "main", "wrong"),
	}

	// A rejected sign-in saves nothing.
	_, err := svc.AddAccount(ctx, input)
	var sie *app.SignInError
	if !errors.As(err, &sie) || !sie.Rejected || sie.Code != "AADSTS50126" || sie.Error() != "AADSTS50126: Incorrect username or password" {
		t.Fatalf("AddAccount wrong password: %v", err)
	}
	accountRows(t, cfg, "main", nil)
	if fa.lastPath() != "/organizations/oauth2/v2.0/token" {
		t.Fatalf("token path = %q", fa.lastPath())
	}

	// Input errors.
	var inputErr *app.InputError
	bad := input
	bad.Name = "Main"
	if _, err := svc.AddAccount(ctx, bad); !errors.As(err, &inputErr) {
		t.Fatalf("bad name: %v", err)
	}
	bad = input
	bad.ClientID = "not-a-guid"
	if _, err := svc.AddAccount(ctx, bad); !errors.As(err, &inputErr) {
		t.Fatalf("bad client_id: %v", err)
	}
	bad = input
	bad.Secret = seal(t, svc, "other", goodPassword) // sealed for another account
	if _, err := svc.AddAccount(ctx, bad); !errors.As(err, &inputErr) || inputErr.Code != "secret_unreadable" {
		t.Fatalf("secret sealed for another name: %v", err)
	}
	bad.Secret = seal(t, svc, "main", "   ")
	if _, err := svc.AddAccount(ctx, bad); !errors.As(err, &inputErr) || inputErr.Code != "secret_empty" {
		t.Fatalf("blank secret: %v", err)
	}
	stale := *seal(t, svc, "main", goodPassword)
	stale.Kid = "AAAAAAAAAAAA"
	bad.Secret = &stale
	if _, err := svc.AddAccount(ctx, bad); !errors.Is(err, app.ErrTransitKeyChanged) {
		t.Fatalf("stale kid: %v", err)
	}

	// A good password adds the account and schedules it within 10 s.
	input.Secret = seal(t, svc, "main", goodPassword)
	sum, err := svc.AddAccount(ctx, input)
	if err != nil {
		t.Fatalf("AddAccount: %v", err)
	}
	if sum.Name != "main" || sum.State != app.StateIdle || sum.Username != "re***@contoso.onmicrosoft.com" || sum.NextRunAt == nil {
		t.Fatalf("summary = %+v", sum)
	}
	if d := sum.NextRunAt.Sub(clk.Now()); d < time.Second || d > 10*time.Second {
		t.Fatalf("next_run_at in %v, want within 10 s", d)
	}
	accountRows(t, cfg, "main", map[string]int{"accounts": 1})
	for _, p := range []string{cfg.Database, cfg.Database + "-wal", cfg.Database + "-shm"} {
		info, err := os.Stat(p)
		if err != nil || info.Mode().Perm() != 0o600 {
			t.Fatalf("%s: %v %v", filepath.Base(p), info, err)
		}
		raw, _ := os.ReadFile(p)
		if strings.Contains(string(raw), "good password") {
			t.Fatalf("%s contains the plain password", filepath.Base(p))
		}
	}
	if _, err := svc.AddAccount(ctx, input); !errors.As(err, &inputErr) || inputErr.Code != "account_exists" {
		t.Fatalf("duplicate: %v", err)
	}

	// The account survives a restart, and a different key refuses to start.
	svc2 := newAccountsService(t, cfg, opts)
	if ov := svc2.Overview(); len(ov.Accounts) != 1 || ov.Accounts[0].Name != "main" {
		t.Fatalf("after restart: %+v", ov.Accounts)
	}
	if svc2.TransitKey().Kid == key.Kid {
		t.Fatal("transit key did not change on restart")
	}
	other := *cfg
	other.EncryptionKey = "another-encryption-key-0123456789abcdef"
	if _, err := app.New(&other, app.Options{Logger: discardLogger()}); err == nil || !strings.Contains(err.Error(), "encryption_key") {
		t.Fatalf("New with another key: %v", err)
	}

	// Updates.
	if _, err := svc.UpdateAccount(ctx, "main", app.AccountUpdate{}); !errors.As(err, &inputErr) {
		t.Fatalf("empty update: %v", err)
	}
	if _, err := svc.UpdateAccount(ctx, "nope", app.AccountUpdate{Secret: seal(t, svc, "nope", goodPassword)}); !errors.Is(err, app.ErrNotFound) {
		t.Fatalf("update unknown: %v", err)
	}
	if _, err := svc.UpdateAccount(ctx, "main", app.AccountUpdate{Secret: seal(t, svc, "main", "wrong")}); !errors.As(err, &sie) {
		t.Fatalf("update wrong password: %v", err)
	}
	tenant := "contoso.onmicrosoft.com"
	if _, err := svc.UpdateAccount(ctx, "main", app.AccountUpdate{Tenant: &tenant}); err != nil {
		t.Fatalf("update tenant: %v", err)
	}
	if fa.lastPath() != "/contoso.onmicrosoft.com/oauth2/v2.0/token" {
		t.Fatalf("token path after tenant change = %q", fa.lastPath())
	}

	// An automatic pause is cleared; a manual pause is kept.
	if _, err := svc.PauseAccount("main", ""); err != nil {
		t.Fatal(err)
	}
	sum, err = svc.UpdateAccount(ctx, "main", app.AccountUpdate{Secret: seal(t, svc, "main", goodPassword)})
	if err != nil || sum.State != app.StatePaused {
		t.Fatalf("update while paused manually: %+v %v", sum, err)
	}

	// Delete removes the state and the notification override.
	if _, err := svc.UpdateAccountNotify("main", app.AccountNotifyUpdate{Mode: "off"}); err != nil {
		t.Fatal(err)
	}
	if err := svc.DeleteAccount("main"); err != nil {
		t.Fatalf("DeleteAccount: %v", err)
	}
	if err := svc.DeleteAccount("main"); !errors.Is(err, app.ErrNotFound) {
		t.Fatalf("second delete: %v", err)
	}
	if n := len(svc.NotifySettings().Accounts); n != 0 {
		t.Fatalf("notify accounts after delete = %d", n)
	}
	accountRows(t, cfg, "main", nil)
	svc3 := newAccountsService(t, cfg, opts)
	if n := len(svc3.Overview().Accounts); n != 0 {
		t.Fatalf("accounts after delete and restart = %d", n)
	}
}

func TestClientSecretAccountDefaultsAndTrim(t *testing.T) {
	fa := newFakeAuthority(t)
	cfg := makeEmptyTestConfig(t, "UTC")
	svc := newAccountsService(t, cfg, app.Options{Authority: fa.URL})

	_, err := svc.AddAccount(context.Background(), app.AccountInput{
		Name: "app", Auth: string(graph.AuthClientSecret), Username: "ops@fabrikam.onmicrosoft.com",
		ClientID: testClientID, Secret: seal(t, svc, "app", "  good-secret\n"),
	})
	if err != nil {
		t.Fatalf("AddAccount: %v", err)
	}
	if fa.lastPath() != "/fabrikam.onmicrosoft.com/oauth2/v2.0/token" {
		t.Fatalf("token path = %q", fa.lastPath())
	}
}

func TestUpdateWhileRunningCancelsRound(t *testing.T) {
	fa := newFakeAuthority(t)
	inGraph := make(chan struct{}, 1)
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case inGraph <- struct{}{}:
		default:
		}
		<-r.Context().Done()
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "UTC", app.TestAccount{
		Name: "main", Auth: graph.AuthPassword, Username: "renew@contoso.onmicrosoft.com",
		ClientID: testClientID, Secret: goodPassword,
	})
	clk := newFakeClock(time.Date(2026, 12, 1, 8, 0, 0, 0, time.UTC))
	svc := newAccountsService(t, cfg, app.Options{
		HTTPClient: graphSrv.Client(), GraphRoot: graphSrv.URL, Authority: fa.URL, Now: clk.Now,
	})

	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	<-inGraph
	sum, err := svc.UpdateAccount(context.Background(), "main", app.AccountUpdate{Secret: seal(t, svc, "main", goodPassword)})
	if err != nil {
		t.Fatalf("UpdateAccount while running: %v", err)
	}
	if sum.State != app.StateRunning {
		t.Fatalf("summary state = %s, want running", sum.State)
	}
	svc.WaitRounds()

	acc := svc.Overview().Accounts[0]
	if acc.State != app.StateIdle || acc.LastRound != nil || acc.NextRunAt == nil {
		t.Fatalf("after canceled round: %+v", acc)
	}
	if d := acc.NextRunAt.Sub(clk.Now()); d > 10*time.Second {
		t.Fatalf("next run in %v, want within 10 s", d)
	}
}

func TestDeleteWhileRunning(t *testing.T) {
	fa := newFakeAuthority(t)
	inGraph := make(chan struct{}, 1)
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case inGraph <- struct{}{}:
		default:
		}
		<-r.Context().Done()
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "UTC", app.TestAccount{
		Name: "main", Auth: graph.AuthPassword, Username: "renew@contoso.onmicrosoft.com",
		ClientID: testClientID, Secret: goodPassword,
	})
	svc := newAccountsService(t, cfg, app.Options{HTTPClient: graphSrv.Client(), GraphRoot: graphSrv.URL, Authority: fa.URL})

	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	<-inGraph
	if err := svc.DeleteAccount("main"); err != nil {
		t.Fatalf("DeleteAccount while running: %v", err)
	}
	svc.WaitRounds()
	if n := len(svc.Overview().Accounts); n != 0 {
		t.Fatalf("accounts = %d", n)
	}
	accountRows(t, cfg, "main", nil)
}
