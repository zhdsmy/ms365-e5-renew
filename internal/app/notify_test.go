package app_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/zhdsmy/ms365-e5-renew/internal/app"
	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

func TestNotifySettingsPersistAndRouteTests(t *testing.T) {
	var (
		mu   sync.Mutex
		hits []string
	)
	hook := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		hits = append(hits, r.URL.Path)
		mu.Unlock()
		w.WriteHeader(http.StatusOK)
	}))
	defer hook.Close()

	cfg := makeTestConfig(t, "UTC",
		app.TestAccount{Name: "main", Auth: graph.AuthPassword, Username: "a@contoso.onmicrosoft.com",
			ClientID: "11111111-1111-1111-1111-111111111111", Tenant: "organizations", Secret: "pw-main"},
		app.TestAccount{Name: "backup", Auth: graph.AuthPassword, Username: "b@contoso.onmicrosoft.com",
			ClientID: "11111111-1111-1111-1111-111111111111", Tenant: "organizations", Secret: "pw-backup"},
	)
	cfg.Notify.BarkURL = hook.URL + "/global"
	newSvc := func() *app.Service {
		svc, err := app.New(cfg, app.Options{Logger: discardLogger(), HTTPClient: hook.Client()})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			_ = svc.Shutdown()
			_ = svc.Close()
		})
		return svc
	}

	svc := newSvc()
	got := svc.NotifySettings()
	if got.Source != app.NotifySourceConfig || got.Locale != notify.DefaultLocale || !got.Global.Bark.Set || got.Global.Events != notify.AllEvents() {
		t.Fatalf("initial settings = %+v", got)
	}
	if len(got.Accounts) != 2 || got.Accounts[0].Name != "main" || got.Accounts[1].Mode != notify.ModeInherit {
		t.Fatalf("initial accounts = %+v", got.Accounts)
	}

	ja := notify.LocaleJA
	if updated, err := svc.UpdateGlobalNotify(app.GlobalNotifyUpdate{Locale: &ja}); err != nil || updated.Locale != notify.LocaleJA {
		t.Fatalf("UpdateGlobalNotify(locale=ja) = %+v, %v", updated, err)
	}

	custom := hook.URL + "/backup-own-key"
	if _, err := svc.UpdateAccountNotify("backup", app.AccountNotifyUpdate{
		Mode:         notify.ModeCustom,
		NotifyUpdate: app.NotifyUpdate{BarkURL: &custom, Events: &notify.Events{Paused: true}},
	}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.UpdateAccountNotify("main", app.AccountNotifyUpdate{Mode: notify.ModeOff}); err != nil {
		t.Fatal(err)
	}

	// A restarted service reads the saved settings and ignores the config block.
	_ = svc.Shutdown()
	_ = svc.Close()
	svc = newSvc()
	got = svc.NotifySettings()
	if got.Source != app.NotifySourceSaved || got.Locale != notify.LocaleJA || got.Accounts[0].Mode != notify.ModeOff ||
		got.Accounts[1].Mode != notify.ModeCustom || !got.Accounts[1].Target.Bark.Set ||
		got.Accounts[1].Target.Events != (notify.Events{Paused: true}) {
		t.Fatalf("reloaded settings = %+v", got)
	}
	if strings.Contains(got.Accounts[1].Target.Bark.Hint, "backup-own-key") {
		t.Fatalf("hint reveals the URL: %q", got.Accounts[1].Target.Bark.Hint)
	}

	ctx := context.Background()
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{}); err != nil {
		t.Fatal(err)
	}
	res, err := svc.TestNotify(ctx, app.NotifyTestRequest{Account: "backup"})
	if err != nil || len(res.Results) != 1 || !res.Results[0].OK {
		t.Fatalf("TestNotify(backup) = %+v, %v", res, err)
	}
	var inputErr *app.InputError
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{Account: "main"}); !errors.As(err, &inputErr) {
		t.Fatalf("TestNotify(main, off) err = %v", err)
	}
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{Account: "nope"}); err != app.ErrNotFound {
		t.Fatalf("TestNotify(nope) err = %v", err)
	}
	mu.Lock()
	defer mu.Unlock()
	if strings.Join(hits, ",") != "/global,/backup-own-key" {
		t.Fatalf("bark hits = %v", hits)
	}
}

func TestNotifyUpdateRejectsBadInput(t *testing.T) {
	svc, err := app.New(makeTestConfig(t, "UTC"), app.Options{Logger: discardLogger()})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()

	bad := "ftp://example.com/x"
	var inputErr *app.InputError
	if _, err := svc.UpdateGlobalNotify(app.GlobalNotifyUpdate{NotifyUpdate: app.NotifyUpdate{BarkURL: &bad}}); !errors.As(err, &inputErr) || inputErr.Code != "invalid_bark_url" {
		t.Fatalf("bad bark url err = %v", err)
	}
	badLocale := "fr"
	if _, err := svc.UpdateGlobalNotify(app.GlobalNotifyUpdate{Locale: &badLocale}); !errors.As(err, &inputErr) || inputErr.Code != "invalid_notify_locale" {
		t.Fatalf("bad locale err = %v", err)
	}
	if _, err := svc.UpdateAccountNotify("main", app.AccountNotifyUpdate{Mode: "loud"}); !errors.As(err, &inputErr) || inputErr.Code != "invalid_notify_mode" {
		t.Fatalf("bad mode err = %v", err)
	}
	if _, err := svc.UpdateAccountNotify("nope", app.AccountNotifyUpdate{Mode: notify.ModeOff}); err != app.ErrNotFound {
		t.Fatalf("unknown account err = %v", err)
	}
	if got := svc.NotifySettings(); got.Source != app.NotifySourceConfig {
		t.Fatalf("a rejected update must not save: source = %q", got.Source)
	}
	if _, err := svc.TestNotify(context.Background(), app.NotifyTestRequest{}); !errors.As(err, &inputErr) {
		t.Fatalf("test without channels err = %v", err)
	}
}

func TestNotifyTestUsesUnsavedEditsAndTelegram(t *testing.T) {
	type sent struct{ path, chat, text string }
	var (
		mu  sync.Mutex
		got []sent
	)
	tg := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			ChatID string `json:"chat_id"`
			Text   string `json:"text"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		mu.Lock()
		got = append(got, sent{r.URL.Path, body.ChatID, body.Text})
		mu.Unlock()
		if body.ChatID != "42" {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(`{"ok":false,"error_code":400,"description":"Bad Request: chat not found"}`))
			return
		}
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer tg.Close()

	cfg := makeTestConfig(t, "UTC", app.TestAccount{Name: "main", Auth: graph.AuthPassword, Username: "a@contoso.onmicrosoft.com",
		ClientID: "11111111-1111-1111-1111-111111111111", Tenant: "organizations", Secret: "pw-main"})
	svc, err := app.New(cfg, app.Options{Logger: discardLogger(), HTTPClient: tg.Client()})
	if err != nil {
		t.Fatal(err)
	}
	defer svc.Shutdown()
	ctx := context.Background()
	str := func(s string) *string { return &s }
	const token = "123456:SECRET_TG_TOKEN_abcdef"
	draft := app.NotifyUpdate{TelegramBotToken: str(token), TelegramChatID: str("42"), TelegramAPIURL: str(tg.URL + "/")}

	// A per-channel test with unsaved Telegram fields, in the saved push language.
	zh := notify.LocaleZHCN
	if _, err := svc.UpdateGlobalNotify(app.GlobalNotifyUpdate{Locale: &zh}); err != nil {
		t.Fatal(err)
	}
	res, err := svc.TestNotify(ctx, app.NotifyTestRequest{Channel: notify.ChannelTelegram, NotifyUpdate: draft})
	if err != nil || len(res.Results) != 1 || res.Results[0].Channel != "telegram" || !res.Results[0].OK {
		t.Fatalf("global draft test = %+v, %v", res, err)
	}
	if got[0].path != "/bot"+token+"/sendMessage" || got[0].chat != "42" || !strings.Contains(got[0].text, "测试推送") {
		t.Fatalf("telegram request = %+v", got[0])
	}
	if s := svc.NotifySettings(); s.Global.Telegram.Set {
		t.Fatalf("a test must not save: %+v", s.Global.Telegram)
	}

	// Telegram's own error text comes back; the token does not.
	bad := draft
	bad.TelegramChatID = str("-100999")
	res, err = svc.TestNotify(ctx, app.NotifyTestRequest{NotifyUpdate: bad})
	if err != nil || len(res.Results) != 1 || res.Results[0].OK || res.Results[0].Status != 400 ||
		res.Results[0].Detail != "Bad Request: chat not found" {
		t.Fatalf("failing telegram test = %+v, %v", res, err)
	}
	if raw, _ := json.Marshal(res); strings.Contains(string(raw), "SECRET_TG_TOKEN") {
		t.Fatalf("result leaks the token: %s", raw)
	}

	// Account test: unsaved channel fields on the account's own target.
	if _, err := svc.UpdateAccountNotify("main", app.AccountNotifyUpdate{Mode: notify.ModeCustom}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{Account: "main", Channel: notify.ChannelTelegram, NotifyUpdate: draft}); err != nil {
		t.Fatal(err)
	}
	var inputErr *app.InputError
	if _, err := svc.UpdateAccountNotify("main", app.AccountNotifyUpdate{Mode: notify.ModeOff}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{Account: "main", NotifyUpdate: draft}); !errors.As(err, &inputErr) || inputErr.Code != "notify_disabled" {
		t.Fatalf("mode off err = %v", err)
	}
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{NotifyUpdate: app.NotifyUpdate{TelegramBotToken: str(token)}}); !errors.As(err, &inputErr) || inputErr.Code != "telegram_incomplete" {
		t.Fatalf("token without chat err = %v", err)
	}
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{Channel: "email", NotifyUpdate: draft}); !errors.As(err, &inputErr) || inputErr.Code != "invalid_notify_channel" {
		t.Fatalf("unknown channel err = %v", err)
	}
	if n := len(got); n != 3 {
		t.Fatalf("telegram requests = %d, want 3", n)
	}

	// Saved Telegram settings show the chat ID and API address, never the token.
	saved, err := svc.UpdateGlobalNotify(app.GlobalNotifyUpdate{NotifyUpdate: draft})
	if err != nil || !saved.Global.Telegram.Set || !saved.Global.Telegram.Enabled || saved.Global.Telegram.TokenHint != "…cdef" ||
		saved.Global.Telegram.ChatID != "42" || saved.Global.Telegram.APIURL != tg.URL {
		t.Fatalf("saved telegram = %+v, %v", saved.Global.Telegram, err)
	}
	if raw, _ := json.Marshal(saved); strings.Contains(string(raw), "SECRET_TG_TOKEN") {
		t.Fatalf("settings leak the token: %s", raw)
	}

	// A switched-off channel keeps its settings. Testing all channels skips
	// it; testing it by name still sends.
	off := false
	saved, err = svc.UpdateGlobalNotify(app.GlobalNotifyUpdate{NotifyUpdate: app.NotifyUpdate{TelegramEnabled: &off}})
	if err != nil || !saved.Global.Telegram.Set || saved.Global.Telegram.Enabled {
		t.Fatalf("switched off telegram = %+v, %v", saved.Global.Telegram, err)
	}
	if _, err := svc.TestNotify(ctx, app.NotifyTestRequest{}); !errors.As(err, &inputErr) || inputErr.Code != "notify_no_channel" {
		t.Fatalf("test all with telegram off err = %v", err)
	}
	if res, err := svc.TestNotify(ctx, app.NotifyTestRequest{Channel: notify.ChannelTelegram}); err != nil || len(res.Results) != 1 || !res.Results[0].OK {
		t.Fatalf("test telegram while off = %+v, %v", res, err)
	}
	if _, err := svc.UpdateGlobalNotify(app.GlobalNotifyUpdate{NotifyUpdate: app.NotifyUpdate{TelegramChatID: str("")}}); !errors.As(err, &inputErr) || inputErr.Code != "telegram_incomplete" {
		t.Fatalf("clearing only the chat ID err = %v", err)
	}
	cleared, err := svc.UpdateGlobalNotify(app.GlobalNotifyUpdate{NotifyUpdate: app.NotifyUpdate{TelegramBotToken: str(""), TelegramChatID: str("")}})
	if err != nil || cleared.Global.Telegram.Set || !cleared.Global.Telegram.Enabled {
		t.Fatalf("cleared telegram = %+v, %v", cleared.Global.Telegram, err)
	}
}
