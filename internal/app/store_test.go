package app_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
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
	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

var (
	importMain = app.TestAccount{
		Name: "main", Auth: graph.AuthPassword, Username: "renew@contoso.onmicrosoft.com",
		ClientID: testClientID, Secret: goodPassword,
	}
	importBackup = app.TestAccount{
		Name: "backup", Auth: graph.AuthClientSecret, Username: "ops@fabrikam.onmicrosoft.com",
		ClientID: testClientID, Secret: "good-secret",
	}
)

func writeJSONFile(t *testing.T, path string, v any) {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
}

func okGraphServer(t *testing.T) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(srv.Close)
	return srv
}

func testRound(id int, at time.Time) app.Round {
	return app.Round{
		RoundSummary: app.RoundSummary{
			ID: id, StartedAt: app.UTC(at), FinishedAt: app.UTC(at.Add(3 * time.Second)),
			Requests: 2, OK: 1, Rejected: 1,
		},
		Results: []app.Result{
			{Endpoint: 1, Permission: "User.Read.All", Method: "GET", Status: 200, Outcome: "ok", ElapsedMs: 120},
			{Endpoint: 4, Permission: "Files.Read.All", Method: "GET", Status: 403, Outcome: "rejected", Code: "accessDenied", ElapsedMs: 80},
		},
	}
}

func TestImportLegacyJSON(t *testing.T) {
	fa := newFakeAuthority(t)
	graphSrv := okGraphServer(t)
	cfg := makeEmptyTestConfig(t, "UTC")
	dir := filepath.Dir(cfg.Database)
	now := time.Date(2026, 12, 1, 8, 0, 0, 0, time.UTC)
	clk := newFakeClock(now)

	if err := app.WriteLegacyAccounts(cfg, cfg.EncryptionKey, importMain, importBackup); err != nil {
		t.Fatal(err)
	}
	future := app.UTC(now.Add(20 * time.Minute))
	writeJSONFile(t, filepath.Join(dir, "state.json"), app.StateFile{
		Version: app.StateSchemaVersion,
		Accounts: map[string]*app.AccountState{
			"main": {
				LastRoundID: 2, // older than its newest round: repaired on import
				NextRunAt:   &future,
				Days: map[string]app.Counters{
					"2026-12-01": {Rounds: 2, Requests: 4, OK: 2, Rejected: 2},
					"2026-11-30": {Rounds: 1, Requests: 2, OK: 1, Rejected: 1},
				},
				Rounds:        []app.Round{testRound(3, now.Add(-time.Hour)), testRound(2, now.Add(-2*time.Hour)), testRound(1, now.Add(-20*time.Hour))},
				Subscriptions: true,
			},
			"backup": {
				LastRoundID: 7,
				Pause:       &app.Pause{Code: app.PauseCodeManual, Reason: "held", Since: app.UTC(now.Add(-time.Hour))},
			},
			"old": {LastRoundID: 99}, // not in accounts.json: dropped
		},
	})
	writeJSONFile(t, filepath.Join(dir, "notify.json"), notify.Settings{
		Version: notify.SettingsVersion,
		Locale:  notify.LocaleJA,
		Global:  notify.Target{BarkURL: "https://api.day.app/global", Events: notify.AllEvents()},
		Accounts: map[string]notify.Override{
			"backup": {Mode: notify.ModeOff},
			"gone":   {Mode: notify.ModeOff}, // not in accounts.json: dropped
		},
	})

	opts := app.Options{HTTPClient: graphSrv.Client(), GraphRoot: graphSrv.URL, Authority: fa.URL, Now: clk.Now}
	svc := newAccountsService(t, cfg, opts)

	ov := svc.Overview()
	if len(ov.Accounts) != 2 || ov.Accounts[0].Name != "main" || ov.Accounts[1].Name != "backup" {
		t.Fatalf("accounts = %+v", ov.Accounts)
	}
	m, b := ov.Accounts[0], ov.Accounts[1]
	if m.State != app.StateIdle || m.NextRunAt == nil || !m.NextRunAt.Equal(future.Time) || m.LastRound == nil || m.LastRound.ID != 3 {
		t.Fatalf("main = %+v", m)
	}
	if ov.Today.Rounds != 2 || ov.Yesterday.Rounds != 1 {
		t.Fatalf("today=%+v yesterday=%+v", ov.Today, ov.Yesterday)
	}
	if b.State != app.StatePaused || b.Pause == nil || b.Pause.Code != app.PauseCodeManual || b.Pause.Reason != "held" {
		t.Fatalf("backup = %+v", b)
	}
	d, err := svc.AccountDetail("main")
	if err != nil {
		t.Fatal(err)
	}
	// Imported rounds keep their counters but not the per-request rows.
	if len(d.RecentRounds) != 3 || d.LastRound == nil || len(d.LastRound.Results) != 0 || d.LastRound.Rejected != 1 {
		t.Fatalf("detail = %+v", d)
	}
	ns := svc.NotifySettings()
	if ns.Source != app.NotifySourceSaved || ns.Locale != notify.LocaleJA || !ns.Global.Bark.Set ||
		ns.Accounts[0].Mode != notify.ModeInherit || ns.Accounts[1].Mode != notify.ModeOff {
		t.Fatalf("notify = %+v", ns)
	}
	sf, err := app.LoadTestState(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if !sf.Accounts["main"].Subscriptions || sf.Accounts["backup"].LastRoundID != 7 {
		t.Fatalf("state = main %+v backup %+v", sf.Accounts["main"], sf.Accounts["backup"])
	}
	accountRows(t, cfg, "old", nil)
	accountRows(t, cfg, "gone", nil)

	for _, name := range []string{"accounts.json", "state.json", "notify.json"} {
		if _, err := os.Stat(filepath.Join(dir, name)); !errors.Is(err, os.ErrNotExist) {
			t.Errorf("%s still present: %v", name, err)
		}
		if _, err := os.Stat(filepath.Join(dir, name+".imported")); err != nil {
			t.Errorf("%s.imported: %v", name, err)
		}
	}

	// The repaired round counter continues after the newest imported round.
	if _, err := svc.TriggerRun("main"); err != nil {
		t.Fatal(err)
	}
	svc.WaitRounds()
	if d, _ := svc.AccountDetail("main"); d.LastRound == nil || d.LastRound.ID != 4 {
		t.Fatalf("round after import = %+v", d.LastRound)
	}

	// A later start does not import again, even if JSON files reappear.
	_ = svc.Shutdown()
	_ = svc.Close()
	extra := app.TestAccount{Name: "extra", Auth: graph.AuthPassword, Username: "x@contoso.onmicrosoft.com", ClientID: testClientID, Secret: "pw"}
	if err := app.WriteLegacyAccounts(cfg, cfg.EncryptionKey, extra); err != nil {
		t.Fatal(err)
	}
	svc2 := newAccountsService(t, cfg, opts)
	if ov := svc2.Overview(); len(ov.Accounts) != 2 {
		t.Fatalf("accounts after restart = %d, want 2", len(ov.Accounts))
	}
	if _, err := os.Stat(filepath.Join(dir, "accounts.json")); err != nil {
		t.Fatalf("accounts.json was touched on the second start: %v", err)
	}
}

func TestImportFailureLeavesFilesAndDatabaseEmpty(t *testing.T) {
	cases := []struct {
		name  string
		setup func(t *testing.T, cfg *config.Config)
		want  string
	}{
		{
			name: "broken state.json",
			setup: func(t *testing.T, cfg *config.Config) {
				if err := app.WriteLegacyAccounts(cfg, cfg.EncryptionKey, importMain); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(filepath.Join(filepath.Dir(cfg.Database), "state.json"), []byte(`{"version":1,"accounts":`), 0o600); err != nil {
					t.Fatal(err)
				}
			},
			want: "decode state.json",
		},
		{
			name: "state.json of an unknown version",
			setup: func(t *testing.T, cfg *config.Config) {
				if err := os.WriteFile(filepath.Join(filepath.Dir(cfg.Database), "state.json"), []byte(`{"version":999,"accounts":{}}`), 0o600); err != nil {
					t.Fatal(err)
				}
			},
			want: "unsupported schema version 999",
		},
		{
			name: "accounts saved with another key",
			setup: func(t *testing.T, cfg *config.Config) {
				if err := app.WriteLegacyAccounts(cfg, "another-encryption-key-0123456789abcdef", importMain); err != nil {
					t.Fatal(err)
				}
				writeJSONFile(t, filepath.Join(filepath.Dir(cfg.Database), "notify.json"), notify.Settings{
					Version: notify.SettingsVersion, Accounts: map[string]notify.Override{"main": {Mode: notify.ModeOff}},
				})
			},
			want: "encryption_key",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			cfg := makeEmptyTestConfig(t, "UTC")
			dir := filepath.Dir(cfg.Database)
			tc.setup(t, cfg)
			before := map[string]string{}
			for _, name := range []string{"accounts.json", "state.json", "notify.json"} {
				if raw, err := os.ReadFile(filepath.Join(dir, name)); err == nil {
					before[name] = string(raw)
				}
			}

			_, err := app.New(cfg, app.Options{Logger: discardLogger()})
			if err == nil || !strings.Contains(err.Error(), tc.want) || !strings.Contains(err.Error(), "nothing was imported") {
				t.Fatalf("New err = %v, want %q", err, tc.want)
			}
			for name, want := range before {
				raw, err := os.ReadFile(filepath.Join(dir, name))
				if err != nil || string(raw) != want {
					t.Errorf("%s changed: %v", name, err)
				}
				if _, err := os.Stat(filepath.Join(dir, name+".imported")); !errors.Is(err, os.ErrNotExist) {
					t.Errorf("%s.imported exists: %v", name, err)
				}
			}
			sf, err := app.LoadTestState(cfg)
			if err != nil || len(sf.Accounts) != 0 {
				t.Fatalf("database after failed import: %+v %v", sf, err)
			}
		})
	}
}

// Notification settings saved by releases that had a webhook channel still
// load. The webhook fields are ignored.
func TestStoredNotifySettingsIgnoreRemovedWebhook(t *testing.T) {
	var (
		mu   sync.Mutex
		hits []string
	)
	bark := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		hits = append(hits, r.URL.Path)
		mu.Unlock()
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(bark.Close)

	cfg := makeTestConfig(t, "UTC", importMain, importBackup)
	global := `{"locale":"ja","global":{"bark_url":"` + bark.URL + `/global","webhook_url":"https://hooks.example.com/global",` +
		`"webhook_disabled":true,"events":{"paused":true,"resumed":true,"resume_failed":true}}}`
	own := `{"bark_url":"","webhook_url":"https://hooks.example.com/own","events":{"paused":true,"resumed":false,"resume_failed":false}}`
	if err := app.WriteRawNotifySettings(cfg, global, map[string]string{"backup": own}); err != nil {
		t.Fatal(err)
	}

	svc := newAccountsService(t, cfg, app.Options{HTTPClient: bark.Client()})
	ns := svc.NotifySettings()
	if ns.Source != app.NotifySourceSaved || ns.Locale != notify.LocaleJA || !ns.Global.Bark.Set || !ns.Global.Bark.Enabled ||
		ns.Global.Events != notify.AllEvents() {
		t.Fatalf("global = %+v", ns)
	}
	if b := ns.Accounts[1]; b.Name != "backup" || b.Mode != notify.ModeCustom || b.Target.Bark.Set ||
		b.Target.Events != (notify.Events{Paused: true}) {
		t.Fatalf("backup = %+v", b)
	}

	ctx := context.Background()
	if res, err := svc.TestNotify(ctx, app.NotifyTestRequest{}); err != nil || len(res.Results) != 1 ||
		res.Results[0].Channel != notify.ChannelBark || !res.Results[0].OK {
		t.Fatalf("TestNotify(global) = %+v, %v", res, err)
	}
	// The account's own target had only a webhook, so no channel is left.
	var inputErr *app.InputError
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{Account: "backup"}); !errors.As(err, &inputErr) || inputErr.Code != "notify_no_channel" {
		t.Fatalf("TestNotify(backup) err = %v", err)
	}
	mu.Lock()
	defer mu.Unlock()
	if strings.Join(hits, ",") != "/global" {
		t.Fatalf("bark hits = %v", hits)
	}
}

func TestDeleteAccountRemovesHistory(t *testing.T) {
	fa := newFakeAuthority(t)
	graphSrv := okGraphServer(t)
	cfg := makeTestConfig(t, "UTC", importMain, importBackup)
	svc := newAccountsService(t, cfg, app.Options{HTTPClient: graphSrv.Client(), GraphRoot: graphSrv.URL, Authority: fa.URL})

	for _, name := range []string{"main", "backup"} {
		if _, err := svc.TriggerRun(name); err != nil {
			t.Fatal(err)
		}
		if _, err := svc.UpdateAccountNotify(name, app.AccountNotifyUpdate{Mode: notify.ModeOff}); err != nil {
			t.Fatal(err)
		}
	}
	svc.WaitRounds()
	full := map[string]int{"accounts": 1, "rounds": 1, "day_counters": 1, "notify_overrides": 1}
	accountRows(t, cfg, "main", full)

	if err := svc.DeleteAccount("main"); err != nil {
		t.Fatal(err)
	}
	accountRows(t, cfg, "main", nil)
	accountRows(t, cfg, "backup", full)
	if ns := svc.NotifySettings(); len(ns.Accounts) != 1 || ns.Accounts[0].Name != "backup" || ns.Accounts[0].Mode != notify.ModeOff {
		t.Fatalf("notify after delete = %+v", ns.Accounts)
	}
}

func TestMigrationDropsResultPaths(t *testing.T) {
	cfg := makeTestConfig(t, "UTC", importMain)
	now := time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC)
	if err := app.SaveTestState(cfg, &app.StateFile{Accounts: map[string]*app.AccountState{
		"main": {LastRoundID: 1, Rounds: []app.Round{testRound(1, now)}, Days: map[string]app.Counters{"2026-11-30": {Rounds: 1, Requests: 2, OK: 1, Rejected: 1}}},
	}}); err != nil {
		t.Fatal(err)
	}
	const marker = "/me/old-result-path-marker"
	old := `[{"path":"` + marker + `","method":"GET","version":"v1.0","status":200,"outcome":"ok","code":"","elapsed_ms":1}]`
	if err := app.DowngradeResults(cfg, "main", 1, old); err != nil {
		t.Fatal(err)
	}

	sf, err := app.LoadTestState(cfg)
	if err != nil {
		t.Fatal(err)
	}
	main := sf.Accounts["main"]
	if len(main.Rounds) != 1 || len(main.Rounds[0].Results) != 0 || main.Rounds[0].Requests != 2 {
		t.Fatalf("round after migration = %+v", main.Rounds)
	}
	if c := main.Days["2026-11-30"]; c.Requests != 2 || c.Rounds != 1 {
		t.Fatalf("day counters after migration = %+v", c)
	}
	for _, suffix := range []string{"", "-wal"} {
		raw, err := os.ReadFile(cfg.Database + suffix)
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(raw), marker) {
			t.Fatalf("database file %q still holds the old path", "db"+suffix)
		}
	}
}

func TestRetentionSettings(t *testing.T) {
	fa := newFakeAuthority(t)
	graphSrv := okGraphServer(t)
	cfg := makeTestConfig(t, "UTC", importMain)
	clk := newFakeClock(time.Date(2026, 11, 30, 10, 0, 0, 0, time.UTC))
	if err := app.SaveTestState(cfg, &app.StateFile{Accounts: map[string]*app.AccountState{
		"main": {Days: map[string]app.Counters{"2026-11-20": {Rounds: 1}, "2026-11-28": {Rounds: 1}}},
	}}); err != nil {
		t.Fatal(err)
	}
	opts := app.Options{HTTPClient: graphSrv.Client(), GraphRoot: graphSrv.URL, Authority: fa.URL, Now: clk.Now}
	svc := newAccountsService(t, cfg, opts)

	got := svc.RetentionSettings()
	if got.Retention != app.DefaultRetention || got.Defaults != app.DefaultRetention || got.Min != app.MinRetention || got.Max != app.MaxRetention {
		t.Fatalf("initial retention = %+v", got)
	}

	var inputErr *app.InputError
	ptr := func(n int) *int { return &n }
	for _, tc := range []struct {
		u    app.RetentionUpdate
		code string
	}{
		{app.RetentionUpdate{}, "no_changes"},
		{app.RetentionUpdate{Rounds: ptr(9)}, "invalid_retention_rounds"},
		{app.RetentionUpdate{Rounds: ptr(501)}, "invalid_retention_rounds"},
		{app.RetentionUpdate{Days: ptr(2)}, "invalid_retention_days"},
		{app.RetentionUpdate{Rounds: ptr(10), Days: ptr(366)}, "invalid_retention_days"},
	} {
		if _, err := svc.UpdateRetention(tc.u); !errors.As(err, &inputErr) || inputErr.Code != tc.code {
			t.Fatalf("UpdateRetention(%+v) err = %v, want %s", tc.u, err, tc.code)
		}
	}
	if got := svc.RetentionSettings(); got.Retention != app.DefaultRetention {
		t.Fatalf("a rejected update changed retention: %+v", got.Retention)
	}

	run := func(n int) {
		t.Helper()
		for range n {
			if _, err := svc.TriggerRun("main"); err != nil {
				t.Fatal(err)
			}
			svc.WaitRounds()
			clk.Advance(time.Minute)
		}
	}
	// The first round drops the day older than 3 days (2026-11-20).
	run(12)
	accountRows(t, cfg, "main", map[string]int{"accounts": 1, "rounds": 12, "day_counters": 2})

	resp, err := svc.UpdateRetention(app.RetentionUpdate{Rounds: ptr(10)})
	if err != nil || resp.Rounds != 10 || resp.Days != 3 {
		t.Fatalf("UpdateRetention(rounds=10) = %+v, %v", resp, err)
	}
	if d, _ := svc.AccountDetail("main"); len(d.RecentRounds) != 10 || d.RecentRounds[0].ID != 12 {
		t.Fatalf("rounds in memory = %d (newest %d)", len(d.RecentRounds), d.RecentRounds[0].ID)
	}
	accountRows(t, cfg, "main", map[string]int{"accounts": 1, "rounds": 10, "day_counters": 2})

	// A day later, saving retention drops 2026-11-28 at once; the next round
	// keeps the rounds at 10.
	clk.Set(time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC))
	if _, err := svc.UpdateRetention(app.RetentionUpdate{Days: ptr(3)}); err != nil {
		t.Fatal(err)
	}
	accountRows(t, cfg, "main", map[string]int{"accounts": 1, "rounds": 10, "day_counters": 1})
	run(1)
	accountRows(t, cfg, "main", map[string]int{"accounts": 1, "rounds": 10, "day_counters": 2})
	if ov := svc.Overview(); ov.Today.Rounds != 1 || ov.Yesterday.Rounds != 12 {
		t.Fatalf("today=%+v yesterday=%+v", ov.Today, ov.Yesterday)
	}

	// Retention survives a restart.
	_ = svc.Shutdown()
	_ = svc.Close()
	svc2 := newAccountsService(t, cfg, opts)
	if got := svc2.RetentionSettings(); got.Rounds != 10 || got.Days != 3 {
		t.Fatalf("retention after restart = %+v", got.Retention)
	}
	if d, _ := svc2.AccountDetail("main"); len(d.RecentRounds) != 10 || d.RecentRounds[0].ID != 13 {
		t.Fatalf("rounds after restart = %d", len(d.RecentRounds))
	}
}

func TestBackupWhileRoundsRun(t *testing.T) {
	fa := newFakeAuthority(t)
	graphSrv := okGraphServer(t)
	cfg := makeTestConfig(t, "UTC", importMain, importBackup)
	svc := newAccountsService(t, cfg, app.Options{HTTPClient: graphSrv.Client(), GraphRoot: graphSrv.URL, Authority: fa.URL})

	stop := make(chan struct{})
	var wg sync.WaitGroup
	// One goroutine starts rounds and waits for them (WaitRounds must not
	// run alongside TriggerRun in another goroutine).
	wg.Go(func() {
		for {
			select {
			case <-stop:
				return
			default:
			}
			for _, name := range []string{"main", "backup"} {
				if _, err := svc.TriggerRun(name); err != nil {
					t.Error(err)
					return
				}
			}
			svc.WaitRounds()
		}
	})
	// API reads run alongside rounds and backups.
	wg.Go(func() {
		for {
			select {
			case <-stop:
				return
			default:
			}
			_ = svc.Overview()
			_, _ = svc.AccountDetail("main")
		}
	})

	dir := t.TempDir()
	for i := range 5 {
		time.Sleep(20 * time.Millisecond)
		dest := filepath.Join(dir, fmt.Sprintf("backup-%d.db", i))
		if err := app.Backup(cfg.Database, dest); err != nil {
			t.Fatalf("Backup %d: %v", i, err)
		}
		info, err := os.Stat(dest)
		if err != nil || info.Mode().Perm() != 0o600 {
			t.Fatalf("backup %d: %v %v", i, info, err)
		}
		if res, err := app.IntegrityCheck(dest); err != nil || res != "ok" {
			t.Fatalf("integrity_check of backup %d = %q, %v", i, res, err)
		}
	}
	close(stop)
	wg.Wait()

	last := filepath.Join(dir, "backup-4.db")
	if err := app.Backup(cfg.Database, last); err == nil || !strings.Contains(err.Error(), "already exists") {
		t.Fatalf("Backup over an existing file: %v", err)
	}
	if err := app.Backup(filepath.Join(dir, "missing.db"), filepath.Join(dir, "x.db")); err == nil {
		t.Fatal("Backup of a missing database succeeded")
	}
	if _, err := os.Stat(filepath.Join(dir, "x.db")); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("failed backup left a file: %v", err)
	}

	// A backup is a working database.
	restored := *cfg
	restored.Database = last
	sf, err := app.LoadTestState(&restored)
	if err != nil || len(sf.Accounts) != 2 || len(sf.Accounts["main"].Rounds) == 0 {
		t.Fatalf("backup contents: %+v %v", sf, err)
	}
}
