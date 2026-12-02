package app_test

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/app"
	"github.com/zhdsmy/ms365-e5-renew/internal/config"
	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

type fakeClock struct {
	mu  sync.Mutex
	now time.Time
}

func newFakeClock(t time.Time) *fakeClock {
	return &fakeClock{now: t.UTC()}
}

func (c *fakeClock) Now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.now
}

func (c *fakeClock) Advance(d time.Duration) {
	c.mu.Lock()
	c.now = c.now.Add(d)
	c.mu.Unlock()
}

func (c *fakeClock) Set(t time.Time) {
	c.mu.Lock()
	c.now = t.UTC()
	c.mu.Unlock()
}

func discardLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

// barkEvent is a notification as received by a Bark server. Event, Account
// and Reason come from the lines of the English body.
type barkEvent struct {
	Event, Account, Reason string
	Text                   string // title and body
}

func decodeBark(t *testing.T, r *http.Request) barkEvent {
	t.Helper()
	var p struct{ Title, Body string }
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		t.Errorf("decode bark payload: %v", err)
	}
	ev := barkEvent{Text: p.Title + "\n" + p.Body}
	for _, line := range strings.Split(p.Body, "\n") {
		key, value, _ := strings.Cut(line, ": ")
		switch key {
		case "Event":
			ev.Event = value
		case "Account":
			ev.Account = value
		case "Reason":
			ev.Reason = value
		}
	}
	return ev
}

func makeTestConfig(t *testing.T, tz string, accounts ...app.TestAccount) *config.Config {
	t.Helper()
	if len(accounts) == 0 {
		accounts = []app.TestAccount{{
			Name:     "main",
			Auth:     graph.AuthPassword,
			Username: "admin@contoso.onmicrosoft.com",
			ClientID: "11111111-1111-1111-1111-111111111111",
			Tenant:   "organizations",
			Secret:   "super-secret-password",
		}}
	}
	cfg := makeEmptyTestConfig(t, tz)
	if err := app.WriteTestAccounts(cfg, accounts...); err != nil {
		t.Fatalf("WriteTestAccounts: %v", err)
	}
	return cfg
}

// makeEmptyTestConfig returns a config whose database has no accounts yet.
func makeEmptyTestConfig(t *testing.T, tz string) *config.Config {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "ms365-e5-renew.db")
	if tz == "" {
		tz = "UTC"
	}
	if _, err := time.LoadLocation(tz); err != nil {
		t.Fatalf("LoadLocation(%q): %v", tz, err)
	}
	// Parse through config.Parse to ensure exact production defaults & validation.
	var sb strings.Builder
	sb.WriteString("listen: 127.0.0.1:8080\n")
	sb.WriteString("timezone: " + tz + "\n")
	sb.WriteString("database: " + dbPath + "\n")
	sb.WriteString("interval_min: 1000s\n")
	sb.WriteString("interval_max: 2000s\n")
	sb.WriteString("resume_after: 24h\n")
	sb.WriteString("concurrency: 4\n")
	sb.WriteString("encryption_key: " + testEncryptionKey + "\n")
	cfg, err := config.Parse([]byte(sb.String()), "test.yaml")
	if err != nil {
		t.Fatalf("config.Parse: %v", err)
	}
	return cfg
}

const testEncryptionKey = "test-encryption-key-0123456789abcdef"

func TestRoundExecutionCachingConcurrencyAndRetention(t *testing.T) {
	var tokenHits atomic.Int32
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tokenHits.Add(1)
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "cached-tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	var (
		inFlight    atomic.Int32
		maxInFlight atomic.Int32
	)
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cur := inFlight.Add(1)
		for {
			prev := maxInFlight.Load()
			if cur <= prev || maxInFlight.CompareAndSwap(prev, cur) {
				break
			}
		}
		time.Sleep(5 * time.Millisecond)
		inFlight.Add(-1)
		w.WriteHeader(http.StatusOK)
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "UTC")
	clk := newFakeClock(time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC))
	svc, err := app.New(cfg, app.Options{
		Version:    "0.1.0",
		Logger:     discardLogger(),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        clk.Now,
		Rand:       rand.New(rand.NewPCG(1, 2)),
	})
	if err != nil {
		t.Fatalf("app.New: %v", err)
	}
	defer svc.Shutdown()

	// Run 2 rounds; token should only be fetched once (cached across rounds).
	for i := 1; i <= 2; i++ {
		if _, err := svc.TriggerRun("main"); err != nil {
			t.Fatalf("TriggerRun %d: %v", i, err)
		}
		svc.WaitRounds()
		clk.Advance(5 * time.Minute)
	}

	if tokenHits.Load() != 1 {
		t.Errorf("tokenHits = %d, want 1 (token reused across rounds)", tokenHits.Load())
	}
	if maxInFlight.Load() > int32(cfg.Concurrency) {
		t.Errorf("maxInFlight = %d exceeded concurrency %d", maxInFlight.Load(), cfg.Concurrency)
	}

	detail, err := svc.AccountDetail("main")
	if err != nil {
		t.Fatalf("AccountDetail: %v", err)
	}
	if detail.LastRound == nil || detail.LastRound.ID != 2 {
		t.Fatalf("LastRound = %+v, want ID 2", detail.LastRound)
	}
	total := len(graph.Available(false))
	if n := len(detail.LastRound.Results); n < min(10, total) || n > total {
		t.Errorf("round request count = %d, want [%d, %d]", n, min(10, total), total)
	}
	// Verify distinct endpoints in a round.
	seen := map[int]bool{}
	for _, r := range detail.LastRound.Results {
		if r.Endpoint <= 0 || r.Permission == "" || seen[r.Endpoint] {
			t.Errorf("bad or duplicate endpoint %d (%q) in single round", r.Endpoint, r.Permission)
		}
		seen[r.Endpoint] = true
	}
	// Verify next_run_at is in [interval_min, interval_max).
	if detail.Account.NextRunAt == nil {
		t.Fatal("expected next_run_at to be set after round")
	}
	wait := detail.Account.NextRunAt.Sub(detail.LastRound.FinishedAt.Time)
	if wait < cfg.IntervalMin || wait >= cfg.IntervalMax {
		t.Errorf("next_run wait = %v, want [%v, %v)", wait, cfg.IntervalMin, cfg.IntervalMax)
	}
	// Verify both rounds were saved.
	sf, err := app.LoadTestState(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if got := sf.Accounts["main"]; got.LastRoundID != 2 || len(got.Rounds) != 2 || got.Days["2026-11-30"].Rounds != 2 {
		t.Errorf("saved state: last_round_id=%d rounds=%d days=%+v", got.LastRoundID, len(got.Rounds), got.Days)
	}
}

func TestPauseRulesAndTransientNeverPauses(t *testing.T) {
	var mode atomic.Int32 // 0=503 all transient, 1=2 rejected + rest transient, 2=1 ok + rest rejected, 3=all 403 rejected, 4=auth error
	var reqIdx atomic.Int32

	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if mode.Load() == 4 {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error":             "invalid_grant",
				"error_description": "AADSTS50126: bad password",
				"error_codes":       []int{50126},
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		idx := reqIdx.Add(1)
		switch mode.Load() {
		case 0:
			w.WriteHeader(http.StatusServiceUnavailable)
		case 1:
			if idx <= 2 {
				w.WriteHeader(http.StatusForbidden)
			} else {
				w.WriteHeader(http.StatusBadGateway)
			}
		case 2:
			if idx == 1 {
				w.WriteHeader(http.StatusOK)
			} else {
				w.WriteHeader(http.StatusForbidden)
			}
		case 3:
			w.WriteHeader(http.StatusForbidden)
		default:
			w.WriteHeader(http.StatusOK)
		}
	}))
	defer graphSrv.Close()

	var (
		notifMu sync.Mutex
		notifs  []barkEvent
	)
	barkSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ev := decodeBark(t, r)
		notifMu.Lock()
		notifs = append(notifs, ev)
		notifMu.Unlock()
		w.WriteHeader(http.StatusOK)
	}))
	defer barkSrv.Close()

	cfg := makeTestConfig(t, "UTC")
	cfg.Notify.BarkURL = barkSrv.URL
	clk := newFakeClock(time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC))

	svc, err := app.New(cfg, app.Options{
		Logger:     discardLogger(),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        clk.Now,
		Rand:       rand.New(rand.NewPCG(10, 20)),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()

	runOnce := func(m int32) app.AccountDetailResponse {
		mode.Store(m)
		reqIdx.Store(0)
		if _, err := svc.TriggerRun("main"); err != nil {
			t.Fatalf("TriggerRun(mode=%d): %v", m, err)
		}
		svc.WaitRounds()
		d, err := svc.AccountDetail("main")
		if err != nil {
			t.Fatal(err)
		}
		return d
	}

	// Case 0: all 503 transient -> must NOT pause.
	d := runOnce(0)
	if d.Account.State != app.StateIdle || d.Account.Pause != nil {
		t.Fatalf("all transient paused account: %+v", d.Account)
	}

	// Case 1: 0 OK, 2 Rejected, rest Transient -> < 3 rejected, must NOT pause.
	d = runOnce(1)
	if d.Account.State != app.StateIdle || d.Account.Pause != nil {
		t.Fatalf("2 rejected + transient paused account: %+v", d.Account)
	}

	// Case 2: 1 OK, rest Rejected -> has 1 OK, must NOT pause.
	d = runOnce(2)
	if d.Account.State != app.StateIdle || d.Account.Pause != nil {
		t.Fatalf("1 OK + rejected paused account: %+v", d.Account)
	}

	// Case 3: 0 OK, >= 3 Rejected -> pauses with all_rejected and notifies.
	d = runOnce(3)
	if d.Account.State != app.StatePaused || d.Account.Pause == nil || d.Account.Pause.Code != app.PauseCodeAllRejected {
		t.Fatalf("expected all_rejected pause, got %+v", d.Account)
	}
	if d.Account.Pause.AutoResumeAt == nil {
		t.Fatal("expected auto_resume_at for automatic pause")
	}

	// Resume manually and test permanent AuthError (need to advance past token cache expiry!).
	if _, err := svc.ResumeAccount("main"); err != nil {
		t.Fatal(err)
	}
	clk.Advance(2 * time.Hour) // expire cached token
	d = runOnce(4)
	if d.Account.State != app.StatePaused || d.Account.Pause == nil || d.Account.Pause.Code != "AADSTS50126" {
		t.Fatalf("expected AADSTS50126 pause, got %+v", d.Account)
	}
	if !strings.Contains(d.Account.Pause.Reason, "Incorrect username or password") {
		t.Errorf("pause reason = %q, want English fallback reason", d.Account.Pause.Reason)
	}
	if d.LastRound.TokenError == nil || d.LastRound.TokenError.Code != "AADSTS50126" {
		t.Errorf("LastRound.TokenError = %+v", d.LastRound.TokenError)
	}

	notifMu.Lock()
	defer notifMu.Unlock()
	if len(notifs) != 2 {
		t.Fatalf("got %d notifications (%+v), want 2 (all_rejected and AADSTS50126)", len(notifs), notifs)
	}
	for _, ev := range notifs {
		if ev.Event != notify.EventPaused || ev.Account != "main" {
			t.Errorf("unexpected notify event: %+v", ev)
		}
		if ev.Reason == "" || strings.Contains(ev.Text, "contoso.onmicrosoft.com") || strings.Contains(ev.Text, "super-secret") {
			t.Errorf("sensitive info leaked in notify: %+v", ev)
		}
	}
}

func TestAutoResumeBackoffAndRestartPersistence(t *testing.T) {
	var failAuth atomic.Bool
	failAuth.Store(true)

	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if failAuth.Load() {
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(map[string]any{
				"error":             "invalid_client",
				"error_description": "AADSTS7000215: bad secret",
				"error_codes":       []int{7000215},
			})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "good-tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer graphSrv.Close()

	var (
		notifMu sync.Mutex
		events  []string
	)
	barkSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ev := decodeBark(t, r)
		notifMu.Lock()
		events = append(events, ev.Event)
		notifMu.Unlock()
		w.WriteHeader(http.StatusOK)
	}))
	defer barkSrv.Close()

	cfg := makeTestConfig(t, "UTC", app.TestAccount{
		Name:     "backup",
		Auth:     graph.AuthClientSecret,
		Username: "ops@fabrikam.onmicrosoft.com",
		ClientID: "22222222-2222-2222-2222-222222222222",
		Secret:   "client-secret-123",
	})
	cfg.Notify.BarkURL = barkSrv.URL

	clk := newFakeClock(time.Date(2026, 11, 30, 9, 0, 0, 0, time.UTC))
	newSvc := func() *app.Service {
		s, err := app.New(cfg, app.Options{
			Logger:     discardLogger(),
			HTTPClient: graphSrv.Client(),
			GraphRoot:  graphSrv.URL,
			Authority:  authSrv.URL,
			Now:        clk.Now,
			Rand:       rand.New(rand.NewPCG(7, 8)),
		})
		if err != nil {
			t.Fatalf("app.New: %v", err)
		}
		return s
	}

	svc := newSvc()
	// Trigger initial pause -> n=1, auto_resume_at = +24h.
	if _, err := svc.TriggerRun("backup"); err != nil {
		t.Fatal(err)
	}
	svc.WaitRounds()

	checkAutoResume := func(s *app.Service, wantDelay time.Duration) time.Time {
		d, err := s.AccountDetail("backup")
		if err != nil {
			t.Fatal(err)
		}
		if d.Account.State != app.StatePaused || d.Account.Pause == nil || d.Account.Pause.AutoResumeAt == nil {
			t.Fatalf("expected paused with auto_resume_at, got %+v", d.Account)
		}
		gotDelay := d.Account.Pause.AutoResumeAt.Sub(d.Account.Pause.Since.Time)
		if gotDelay != wantDelay {
			t.Fatalf("backoff delay = %v, want %v", gotDelay, wantDelay)
		}
		return d.Account.Pause.AutoResumeAt.Time
	}

	resume1 := checkAutoResume(svc, 24*time.Hour)
	_ = svc.Shutdown()
	_ = svc.Close()

	// Restart process 12h later: timer must NOT reset!
	clk.Advance(12 * time.Hour)
	svc = newSvc()
	d, _ := svc.AccountDetail("backup")
	if !d.Account.Pause.AutoResumeAt.Equal(resume1) {
		t.Fatalf("restart reset auto_resume_at: got %v, want %v", d.Account.Pause.AutoResumeAt, resume1)
	}
	if launched := svc.Step(); launched != 0 {
		t.Fatalf("should not probe before auto_resume_at, launched=%d", launched)
	}

	// Advance to resume1 -> probe fails -> n=2 -> backoff 48h.
	clk.Set(resume1)
	if launched := svc.Step(); launched != 1 {
		t.Fatalf("expected 1 probe at resume1, got %d", launched)
	}
	svc.WaitRounds()
	resume2 := checkAutoResume(svc, 48*time.Hour)

	// Advance to resume2 -> probe fails -> n=3 -> backoff 96h.
	clk.Set(resume2)
	svc.Step()
	svc.WaitRounds()
	resume3 := checkAutoResume(svc, 96*time.Hour)

	// Advance to resume3 -> probe fails -> n=4 -> backoff capped at 7 days (168h).
	clk.Set(resume3)
	svc.Step()
	svc.WaitRounds()
	resume4 := checkAutoResume(svc, 7*24*time.Hour)

	// Advance to resume4 -> probe fails -> n=5 -> still capped at 7 days.
	clk.Set(resume4)
	svc.Step()
	svc.WaitRounds()
	resume5 := checkAutoResume(svc, 7*24*time.Hour)

	// Restart again before resume5, fix auth, advance to resume5 -> probe succeeds, n resets!
	_ = svc.Shutdown()
	_ = svc.Close()
	svc = newSvc()
	failAuth.Store(false)
	clk.Set(resume5)
	if launched := svc.Step(); launched != 1 {
		t.Fatalf("expected 1 probe at resume5, got %d", launched)
	}
	svc.WaitRounds()

	d, _ = svc.AccountDetail("backup")
	if d.Account.State != app.StateIdle || d.Account.Pause != nil || d.Account.NextRunAt == nil {
		t.Fatalf("expected active after successful auto-resume, got %+v", d.Account)
	}

	// Verify n was reset: expire token, fail auth again -> next pause should be 24h (n=1), not 7d!
	failAuth.Store(true)
	clk.Advance(2 * time.Hour)
	if _, err := svc.TriggerRun("backup"); err != nil {
		t.Fatal(err)
	}
	svc.WaitRounds()
	checkAutoResume(svc, 24*time.Hour)
	_ = svc.Shutdown()

	notifMu.Lock()
	defer notifMu.Unlock()
	wantEvents := []string{
		notify.EventPaused,
		notify.EventResumeFailed,
		notify.EventResumeFailed,
		notify.EventResumeFailed,
		notify.EventResumeFailed,
		notify.EventResumed,
		notify.EventPaused,
	}
	if len(events) != len(wantEvents) {
		t.Fatalf("events = %v, want %v", events, wantEvents)
	}
	for i := range wantEvents {
		if events[i] != wantEvents[i] {
			t.Errorf("events[%d] = %q, want %q", i, events[i], wantEvents[i])
		}
	}
}

func TestDayRolloverInNonUTCTimezone(t *testing.T) {
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "Asia/Shanghai")
	// 2026-11-30 15:55:00Z is 2026-11-30 23:55:00 +08:00 (still Nov 30 in Asia/Shanghai).
	clk := newFakeClock(time.Date(2026, 11, 30, 15, 55, 0, 0, time.UTC))
	svc, err := app.New(cfg, app.Options{
		Logger:     discardLogger(),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        clk.Now,
		Rand:       rand.New(rand.NewPCG(3, 4)),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()

	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	svc.WaitRounds()

	ov1 := svc.Overview()
	if ov1.Today.Rounds != 1 || ov1.Yesterday.Rounds != 0 {
		t.Fatalf("before midnight +08: today=%+v yesterday=%+v", ov1.Today, ov1.Yesterday)
	}

	// Advance 10 minutes -> 2026-11-30 16:05:00Z = 2026-12-01 00:05:00 +08:00 (still Nov 30 in UTC, Dec 1 in Asia/Shanghai!).
	clk.Advance(10 * time.Minute)
	ov2 := svc.Overview()
	if ov2.Today.Rounds != 0 || ov2.Yesterday.Rounds != 1 {
		t.Fatalf("after midnight +08: today=%+v yesterday=%+v", ov2.Today, ov2.Yesterday)
	}

	// Run another round on Dec 1 +08.
	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	svc.WaitRounds()

	ov3 := svc.Overview()
	if ov3.Today.Rounds != 1 || ov3.Yesterday.Rounds != 1 {
		t.Fatalf("after Dec 1 round: today=%+v yesterday=%+v", ov3.Today, ov3.Yesterday)
	}
}

func TestStaggerAndControlErrors(t *testing.T) {
	started := make(chan struct{}, 1)
	release := make(chan struct{})

	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case started <- struct{}{}:
		default:
		}
		<-release
		w.WriteHeader(http.StatusOK)
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "UTC",
		app.TestAccount{Name: "a1", Auth: graph.AuthPassword, Username: "u1@c.com", ClientID: "11111111-1111-1111-1111-111111111111", Secret: "pw1"},
		app.TestAccount{Name: "a2", Auth: graph.AuthPassword, Username: "u2@c.com", ClientID: "22222222-2222-2222-2222-222222222222", Secret: "pw2"},
	)

	// Pre-seed state with a future next_run_at for a1.
	baseNow := time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC)
	future := app.UTC(baseNow.Add(15 * time.Minute))
	err := app.SaveTestState(cfg, &app.StateFile{
		Accounts: map[string]*app.AccountState{
			"a1": {LastRoundID: 5, NextRunAt: &future},
		},
	})
	if err != nil {
		t.Fatal(err)
	}

	clk := newFakeClock(baseNow)
	svc, err := app.New(cfg, app.Options{
		Logger:     discardLogger(),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        clk.Now,
		Rand:       rand.New(rand.NewPCG(42, 43)),
	})
	if err != nil {
		t.Fatal(err)
	}

	ov := svc.Overview()
	if len(ov.Accounts) != 2 {
		t.Fatalf("expected 2 accounts, got %d", len(ov.Accounts))
	}
	// a1 honors persisted future next_run_at.
	if !ov.Accounts[0].NextRunAt.Equal(future.Time) {
		t.Errorf("a1 NextRunAt = %v, want persisted %v", ov.Accounts[0].NextRunAt, future.Time)
	}
	// a2 starts in [10s, 60s).
	d2 := ov.Accounts[1].NextRunAt.Sub(baseNow)
	if d2 < 10*time.Second || d2 >= 60*time.Second {
		t.Errorf("a2 initial delay = %v, want [10s, 60s)", d2)
	}

	// Pause a2 manually, then pausing again preserves original reason/since.
	p1, err := svc.PauseAccount("a2", "维护中")
	if err != nil || p1.State != app.StatePaused || p1.Pause.Code != app.PauseCodeManual || p1.Pause.AutoResumeAt != nil {
		t.Fatalf("manual pause got %+v err=%v", p1, err)
	}
	clk.Advance(5 * time.Minute)
	p2, err := svc.PauseAccount("a2", "新原因")
	if err != nil || p2.Pause.Reason != "维护中" || !p2.Pause.Since.Equal(p1.Pause.Since.Time) {
		t.Fatalf("second pause should preserve existing pause: got %+v", p2.Pause)
	}
	// TriggerRun on paused returns ErrPaused.
	if _, err := svc.TriggerRun("a2"); !errors.Is(err, app.ErrPaused) {
		t.Fatalf("TriggerRun on paused got %v, want ErrPaused", err)
	}

	// Resume a2 -> idle with next_run_at within 10s.
	resumed, err := svc.ResumeAccount("a2")
	if err != nil || resumed.State != app.StateIdle || resumed.NextRunAt == nil {
		t.Fatalf("ResumeAccount got %+v err=%v", resumed, err)
	}
	if delta := resumed.NextRunAt.Sub(clk.Now()); delta < 0 || delta > 10*time.Second {
		t.Errorf("resumed next_run_at delta = %v, want within 10s", delta)
	}

	// TriggerRun on a1 -> running; second TriggerRun returns ErrBusy.
	running, err := svc.TriggerRun("a1")
	if err != nil || running.State != app.StateRunning || running.NextRunAt != nil {
		t.Fatalf("TriggerRun a1 got %+v err=%v", running, err)
	}
	<-started
	if _, err := svc.TriggerRun("a1"); !errors.Is(err, app.ErrBusy) {
		t.Fatalf("second TriggerRun got %v, want ErrBusy", err)
	}

	// Graceful shutdown waits for running round and persists state.
	done := make(chan error, 1)
	go func() {
		done <- svc.Shutdown()
	}()
	close(release)
	if err := <-done; err != nil {
		t.Fatalf("Shutdown: %v", err)
	}

	sf, err := app.LoadTestState(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if sf.Accounts["a1"].LastRoundID != 6 {
		t.Errorf("a1 LastRoundID = %d, want 6", sf.Accounts["a1"].LastRoundID)
	}
}

func TestRetentionCap50AndEndpointStatsSorting(t *testing.T) {
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "UTC")
	clk := newFakeClock(time.Date(2026, 11, 30, 0, 0, 0, 0, time.UTC))
	svc, err := app.New(cfg, app.Options{
		Logger:     discardLogger(),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        clk.Now,
		Rand:       rand.New(rand.NewPCG(99, 100)),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()

	for i := 0; i < 55; i++ {
		if _, err := svc.TriggerRun("main"); err != nil {
			t.Fatalf("TriggerRun %d: %v", i, err)
		}
		svc.WaitRounds()
		clk.Advance(time.Minute)
	}

	d, err := svc.AccountDetail("main")
	if err != nil {
		t.Fatal(err)
	}
	if len(d.RecentRounds) != app.DefaultRetention.Rounds {
		t.Fatalf("len(RecentRounds) = %d, want %d", len(d.RecentRounds), app.DefaultRetention.Rounds)
	}
	if d.RecentRounds[0].ID != 55 || d.RecentRounds[49].ID != 6 {
		t.Errorf("round IDs newest=%d oldest=%d, want 55..6", d.RecentRounds[0].ID, d.RecentRounds[49].ID)
	}
	for i := 1; i < len(d.EndpointStats); i++ {
		if d.EndpointStats[i-1].Endpoint >= d.EndpointStats[i].Endpoint {
			t.Errorf("endpoint_stats not sorted by endpoint: %d >= %d", d.EndpointStats[i-1].Endpoint, d.EndpointStats[i].Endpoint)
		}
	}
}

func TestAutoResumeProbeWithAllTransientStillFails(t *testing.T) {
	var mode atomic.Int32 // 0=403 all rejected, 1=503 all transient
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if mode.Load() == 0 {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		w.WriteHeader(http.StatusServiceUnavailable)
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "UTC")
	clk := newFakeClock(time.Date(2026, 11, 30, 8, 0, 0, 0, time.UTC))
	svc, err := app.New(cfg, app.Options{
		Logger:     discardLogger(),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        clk.Now,
		Rand:       rand.New(rand.NewPCG(5, 6)),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()

	// Pause due to all_rejected -> n=1 (24h).
	mode.Store(0)
	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	svc.WaitRounds()
	d, _ := svc.AccountDetail("main")
	if d.Account.State != app.StatePaused || d.Account.Pause.Code != app.PauseCodeAllRejected {
		t.Fatalf("expected all_rejected pause, got %+v", d.Account)
	}

	// At auto_resume_at, Graph returns all 503 (0 OK) -> probe fails -> re-pauses with n=2 (48h) preserving code.
	mode.Store(1)
	clk.Set(d.Account.Pause.AutoResumeAt.Time)
	if launched := svc.Step(); launched != 1 {
		t.Fatalf("expected 1 probe, got %d", launched)
	}
	svc.WaitRounds()
	d2, _ := svc.AccountDetail("main")
	if d2.Account.State != app.StatePaused || d2.Account.Pause == nil {
		t.Fatalf("expected re-pause after 0-OK transient probe, got %+v", d2.Account)
	}
	if d2.Account.Pause.Code != app.PauseCodeAllRejected {
		t.Errorf("code = %q, want %q", d2.Account.Pause.Code, app.PauseCodeAllRejected)
	}
	if got := d2.Account.Pause.AutoResumeAt.Sub(d2.Account.Pause.Since.Time); got != 48*time.Hour {
		t.Errorf("backoff = %v, want 48h", got)
	}
}

func TestProbeCanceledByDrainCancelAndManualPause(t *testing.T) {
	t.Run("shutdown drainCancel restores prior pause without incrementing count or notifying", func(t *testing.T) {
		var failAuth atomic.Bool
		failAuth.Store(true)
		probeStarted := make(chan struct{}, 1)
		release := make(chan struct{})

		authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if failAuth.Load() {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]any{
					"error":       "invalid_grant",
					"error_codes": []int{50126},
				})
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
		}))
		defer authSrv.Close()

		graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			select {
			case probeStarted <- struct{}{}:
			default:
			}
			select {
			case <-r.Context().Done():
			case <-release:
			}
		}))
		defer graphSrv.Close()
		defer close(release)

		var (
			notifMu sync.Mutex
			events  []string
		)
		barkSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ev := decodeBark(t, r)
			notifMu.Lock()
			events = append(events, ev.Event)
			notifMu.Unlock()
			w.WriteHeader(http.StatusOK)
		}))
		defer barkSrv.Close()

		cfg := makeTestConfig(t, "UTC")
		cfg.Notify.BarkURL = barkSrv.URL
		clk := newFakeClock(time.Date(2026, 11, 30, 8, 0, 0, 0, time.UTC))

		svc, err := app.New(cfg, app.Options{
			Logger:          discardLogger(),
			HTTPClient:      graphSrv.Client(),
			GraphRoot:       graphSrv.URL,
			Authority:       authSrv.URL,
			Now:             clk.Now,
			Rand:            rand.New(rand.NewPCG(11, 12)),
			ShutdownTimeout: 40 * time.Millisecond,
		})
		if err != nil {
			t.Fatal(err)
		}

		// Pause account automatically (n=1, 24h backoff).
		if _, err := svc.TriggerRun("main"); err != nil {
			t.Fatal(err)
		}
		svc.WaitRounds()
		d1, _ := svc.AccountDetail("main")
		origPause := *d1.Account.Pause
		origRounds := len(d1.RecentRounds)

		// At auto_resume_at, allow token to succeed and block inside Graph requests.
		failAuth.Store(false)
		clk.Set(origPause.AutoResumeAt.Time)
		if launched := svc.Step(); launched != 1 {
			t.Fatalf("expected 1 probe, got %d", launched)
		}
		<-probeStarted

		// Trigger shutdown: 40ms grace expires and calls drainCancel().
		if err := svc.Shutdown(); err != nil {
			t.Fatalf("Shutdown: %v", err)
		}

		sf, err := app.LoadTestState(cfg)
		if err != nil {
			t.Fatal(err)
		}
		accState := sf.Accounts["main"]
		if accState.AutoPauseCount != 1 {
			t.Fatalf("AutoPauseCount = %d, want 1 (unchanged)", accState.AutoPauseCount)
		}
		if accState.Pause == nil || accState.Pause.Code != origPause.Code ||
			!accState.Pause.Since.Equal(origPause.Since.Time) ||
			accState.Pause.AutoResumeAt == nil || !accState.Pause.AutoResumeAt.Equal(origPause.AutoResumeAt.Time) {
			t.Fatalf("pause mutated on drainCancel: got %+v, want %+v", accState.Pause, origPause)
		}
		if len(accState.Rounds) != origRounds {
			t.Fatalf("aborted probe was recorded: rounds=%d, want %d", len(accState.Rounds), origRounds)
		}

		notifMu.Lock()
		defer notifMu.Unlock()
		if len(events) != 1 || events[0] != notify.EventPaused {
			t.Fatalf("unexpected notifications (must not include resume_failed): %v", events)
		}
	})

	t.Run("manual pause during probe and pause-then-resume during running round never score aborted round", func(t *testing.T) {
		inGraph := make(chan struct{}, 1)
		release := make(chan struct{})

		authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
		}))
		defer authSrv.Close()

		graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			select {
			case inGraph <- struct{}{}:
			default:
			}
			select {
			case <-r.Context().Done():
			case <-release:
				w.WriteHeader(http.StatusOK)
			}
		}))
		defer graphSrv.Close()

		var (
			notifMu sync.Mutex
			events  []string
		)
		barkSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ev := decodeBark(t, r)
			notifMu.Lock()
			events = append(events, ev.Event)
			notifMu.Unlock()
			w.WriteHeader(http.StatusOK)
		}))
		defer barkSrv.Close()

		cfg := makeTestConfig(t, "UTC")
		cfg.Notify.BarkURL = barkSrv.URL
		clk := newFakeClock(time.Date(2026, 11, 30, 8, 0, 0, 0, time.UTC))

		// Pre-seed an automatic pause due immediately so Step() starts a probe.
		due := app.UTC(clk.Now())
		if err := app.SaveTestState(cfg, &app.StateFile{
			Accounts: map[string]*app.AccountState{
				"main": {
					LastRoundID:    3,
					AutoPauseCount: 2,
					Pause: &app.Pause{
						Code:         "AADSTS50126",
						Reason:       "Incorrect username or password",
						Since:        app.UTC(clk.Now().Add(-48 * time.Hour)),
						AutoResumeAt: &due,
					},
				},
			},
		}); err != nil {
			t.Fatal(err)
		}

		svc, err := app.New(cfg, app.Options{
			Logger:     discardLogger(),
			HTTPClient: graphSrv.Client(),
			GraphRoot:  graphSrv.URL,
			Authority:  authSrv.URL,
			Now:        clk.Now,
			Rand:       rand.New(rand.NewPCG(13, 14)),
		})
		if err != nil {
			t.Fatal(err)
		}
		defer svc.Shutdown()

		// Start probe, then manually pause -> then immediately resume before goroutine exits.
		if launched := svc.Step(); launched != 1 {
			t.Fatalf("expected 1 probe, got %d", launched)
		}
		<-inGraph

		paused, err := svc.PauseAccount("main", "人工接管")
		if err != nil || paused.State != app.StatePaused || paused.Pause.Code != app.PauseCodeManual {
			t.Fatalf("PauseAccount got %+v err=%v", paused, err)
		}

		// Resume immediately after pause (possibly while canceled goroutine still unwinds).
		if _, err := svc.ResumeAccount("main"); err != nil {
			t.Fatalf("ResumeAccount: %v", err)
		}
		svc.WaitRounds()

		d, _ := svc.AccountDetail("main")
		if d.LastRound != nil || len(d.RecentRounds) != 0 || d.Account.Today.Rounds != 0 {
			t.Fatalf("canceled round was recorded as complete: last=%+v today=%+v", d.LastRound, d.Account.Today)
		}
		if d.Account.State != app.StateIdle || d.Account.NextRunAt == nil {
			t.Fatalf("expected idle with scheduled next_run_at after pause+resume, got %+v", d.Account)
		}
		if delta := d.Account.NextRunAt.Sub(clk.Now()); delta < 0 || delta > 10*time.Second {
			t.Fatalf("next_run_at delta = %v, want within 10s", delta)
		}

		notifMu.Lock()
		defer notifMu.Unlock()
		if len(events) != 0 {
			t.Fatalf("expected 0 notifications for canceled probe, got %v", events)
		}
		close(release)
	})
}

func TestMidRoundAuthErrStopsRemainingRequests(t *testing.T) {
	var (
		authCalls  atomic.Int32
		graphCalls atomic.Int32
		revoke     atomic.Bool
	)
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		n := authCalls.Add(1)
		if n == 1 {
			_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok-initial", "expires_in": 3600})
			return
		}
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"error":       "invalid_grant",
			"error_codes": []int{50126},
		})
	}))
	defer authSrv.Close()

	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		graphCalls.Add(1)
		if revoke.Load() {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"code":"InvalidAuthenticationToken"}}`))
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "UTC")
	cfg.Concurrency = 4
	clk := newFakeClock(time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC))
	svc, err := app.New(cfg, app.Options{
		Logger:     discardLogger(),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        clk.Now,
		Rand:       rand.New(rand.NewPCG(101, 102)),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()

	// Round 1 succeeds and caches tok-initial.
	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	svc.WaitRounds()
	if authCalls.Load() != 1 {
		t.Fatalf("after round 1 authCalls = %d, want 1", authCalls.Load())
	}

	// Round 2: Graph returns 401 on cached token; refresh returns AADSTS50126.
	// Remaining endpoints must stop immediately and Entra must only be hit ONCE for refresh.
	graphCalls.Store(0)
	revoke.Store(true)
	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	svc.WaitRounds()

	if got := authCalls.Load(); got != 2 {
		t.Fatalf("authCalls = %d, want 2 (only 1 refresh attempt, never per-endpoint)", got)
	}
	if got := graphCalls.Load(); got > int32(cfg.Concurrency*2) {
		t.Fatalf("graphCalls = %d, expected round to abort early instead of running all endpoints", got)
	}
	d, _ := svc.AccountDetail("main")
	if d.Account.State != app.StatePaused || d.Account.Pause == nil || d.Account.Pause.Code != "AADSTS50126" {
		t.Fatalf("expected AADSTS50126 pause, got %+v", d.Account)
	}
}

func TestStartupFailsWhenDatabaseUnusable(t *testing.T) {
	t.Run("database path is a directory", func(t *testing.T) {
		cfg := makeTestConfig(t, "UTC")
		cfg.Database = filepath.Join(t.TempDir(), "db-dir")
		if err := os.MkdirAll(cfg.Database, 0o755); err != nil {
			t.Fatal(err)
		}
		if _, err := app.New(cfg, app.Options{Logger: discardLogger()}); err == nil {
			t.Fatal("expected app.New to fail when database is a directory")
		}
	})

	t.Run("database directory is read-only", func(t *testing.T) {
		if os.Geteuid() == 0 {
			t.Skip("root bypasses directory write permissions")
		}
		cfg := makeTestConfig(t, "UTC")
		dir := filepath.Dir(cfg.Database)
		if err := os.Chmod(cfg.Database, 0o400); err != nil {
			t.Fatal(err)
		}
		if err := os.Chmod(dir, 0o500); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			_ = os.Chmod(dir, 0o700)
			_ = os.Chmod(cfg.Database, 0o600)
		})
		_, err := app.New(cfg, app.Options{Logger: discardLogger()})
		if err == nil {
			t.Fatal("expected app.New to fail when the database is read-only")
		}
	})
}

func TestStaggerMultipleNewAccounts(t *testing.T) {
	cfg := makeTestConfig(t, "UTC",
		app.TestAccount{Name: "a1", Auth: graph.AuthPassword, Username: "u1@c.com", ClientID: "11111111-1111-1111-1111-111111111111", Secret: "pw1"},
		app.TestAccount{Name: "a2", Auth: graph.AuthPassword, Username: "u2@c.com", ClientID: "22222222-2222-2222-2222-222222222222", Secret: "pw2"},
		app.TestAccount{Name: "a3", Auth: graph.AuthPassword, Username: "u3@c.com", ClientID: "33333333-3333-3333-3333-333333333333", Secret: "pw3"},
	)
	baseNow := time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC)
	svc, err := app.New(cfg, app.Options{
		Logger: discardLogger(),
		Now:    func() time.Time { return baseNow },
		Rand:   rand.New(rand.NewPCG(77, 88)),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()

	ov := svc.Overview()
	if len(ov.Accounts) != 3 {
		t.Fatalf("len(Accounts) = %d, want 3", len(ov.Accounts))
	}
	var prev time.Time
	for i, acc := range ov.Accounts {
		if acc.NextRunAt == nil {
			t.Fatalf("account %s has nil NextRunAt", acc.Name)
		}
		d := acc.NextRunAt.Sub(baseNow)
		if d < 10*time.Second || d >= 60*time.Second {
			t.Errorf("account %s delay = %v, want [10s, 60s)", acc.Name, d)
		}
		if i > 0 && !acc.NextRunAt.After(prev) {
			t.Errorf("accounts not staggered: %s (%v) <= prev (%v)", acc.Name, acc.NextRunAt, prev)
		}
		prev = acc.NextRunAt.Time
	}
}

func TestConcurrentPauseResumeRunWhileRunning(t *testing.T) {
	inGraph := make(chan struct{}, 1)
	release := make(chan struct{})

	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case inGraph <- struct{}{}:
		default:
		}
		select {
		case <-r.Context().Done():
		case <-release:
			w.WriteHeader(http.StatusOK)
		}
	}))
	defer graphSrv.Close()

	cfg := makeTestConfig(t, "UTC")
	clk := newFakeClock(time.Date(2026, 11, 30, 12, 0, 0, 0, time.UTC))
	svc, err := app.New(cfg, app.Options{
		Logger:     discardLogger(),
		HTTPClient: graphSrv.Client(),
		GraphRoot:  graphSrv.URL,
		Authority:  authSrv.URL,
		Now:        clk.Now,
		Rand:       rand.New(rand.NewPCG(201, 202)),
	})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()

	// First check Resume while an uncanceled round is genuinely in progress:
	// per docs/api.md, Resume returns state "running" and that round decides next_run_at.
	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	<-inGraph
	resSum, err := svc.ResumeAccount("main")
	if err != nil {
		t.Fatalf("ResumeAccount while running: %v", err)
	}
	if resSum.State != app.StateRunning || resSum.NextRunAt != nil || resSum.Pause != nil {
		t.Fatalf("ResumeAccount while running got %+v, want state=running", resSum)
	}

	// Now hammer Pause / Resume / TriggerRun / Overview / AccountDetail concurrently under -race.
	var wg sync.WaitGroup
	for i := range 6 {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for j := range 5 {
				switch (id + j) % 5 {
				case 0:
					_, _ = svc.PauseAccount("main", "race-test")
				case 1:
					_, _ = svc.ResumeAccount("main")
				case 2:
					_, _ = svc.TriggerRun("main")
				case 3:
					ov := svc.Overview()
					acc := ov.Accounts[0]
					if (acc.State == app.StatePaused) != (acc.Pause != nil) {
						t.Errorf("invariant violated: state=%s pause=%+v", acc.State, acc.Pause)
					}
					if acc.State != app.StateIdle && acc.NextRunAt != nil {
						t.Errorf("invariant violated: state=%s next_run_at=%v", acc.State, acc.NextRunAt)
					}
				case 4:
					_, _ = svc.AccountDetail("main")
				}
			}
		}(i)
	}
	close(release)
	wg.Wait()
	svc.WaitRounds()

	// Final state must satisfy all API invariants.
	ov := svc.Overview()
	acc := ov.Accounts[0]
	if (acc.State == app.StatePaused) != (acc.Pause != nil) {
		t.Fatalf("final invariant violated: state=%s pause=%+v", acc.State, acc.Pause)
	}
	if acc.State == app.StateIdle && acc.NextRunAt == nil {
		t.Fatalf("final idle account missing next_run_at: %+v", acc)
	}
}
