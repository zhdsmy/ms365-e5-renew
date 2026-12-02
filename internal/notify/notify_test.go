package notify_test

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

func TestNotifierBarkAndTelegram(t *testing.T) {
	var gotBark map[string]string
	var gotTelegram map[string]string
	var telegramPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("method = %s", r.Method)
		}
		target := &gotBark
		if strings.HasPrefix(r.URL.Path, "/bot") {
			telegramPath, target = r.URL.Path, &gotTelegram
		}
		if err := json.NewDecoder(r.Body).Decode(target); err != nil {
			t.Errorf("decode %s: %v", r.URL.Path, err)
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	n := &notify.Notifier{
		BarkURL:          srv.URL + "/SECRET_DEVICE_KEY",
		TelegramBotToken: "123456:SECRET_BOT_TOKEN",
		TelegramChatID:   "-10042",
		TelegramAPIURL:   srv.URL + "/",
		HTTP:             srv.Client(),
	}
	ts := time.Date(2026, 11, 30, 9, 12, 7, 999000000, time.UTC)
	results := n.Deliver(context.Background(), notify.Event{
		Event:      notify.EventPaused,
		Account:    "backup",
		Reason:     "Incorrect client secret",
		ReasonCode: "AADSTS7000215",
		Time:       ts,
	})

	if len(results) != 2 || results[0].Channel != notify.ChannelBark || !results[0].OK ||
		results[1].Channel != notify.ChannelTelegram || !results[1].OK {
		t.Fatalf("results = %+v", results)
	}
	wantTitle := "ms365-e5-renew: backup paused automatically"
	wantBody := "Event: paused\nAccount: backup\nReason: Incorrect client secret\nTime: 2026-11-30T09:12:07Z"
	if gotBark["title"] != wantTitle || gotBark["body"] != wantBody || gotBark["group"] != "ms365-e5-renew" {
		t.Fatalf("unexpected bark payload: %+v", gotBark)
	}
	if telegramPath != "/bot123456:SECRET_BOT_TOKEN/sendMessage" || gotTelegram["chat_id"] != "-10042" ||
		gotTelegram["text"] != wantTitle+"\n\n"+wantBody {
		t.Fatalf("unexpected telegram request: path=%q payload=%+v", telegramPath, gotTelegram)
	}
}

func TestNotifierLocales(t *testing.T) {
	var gotBark map[string]string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&gotBark)
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	ts := time.Date(2026, 11, 30, 9, 12, 7, 0, time.UTC)

	cases := []struct {
		locale      string
		wantGlobal  string
		wantTestEvt string
		wantTestMsg string
		wantReject  string
		wantAADSTS  string
	}{
		{
			locale:      notify.LocaleEN,
			wantGlobal:  "Global",
			wantTestEvt: "test notification",
			wantTestMsg: "This is a test notification",
			wantReject:  "All requests rejected in this round (0 succeeded, 5 rejected)",
			wantAADSTS:  "Incorrect client secret",
		},
		{
			locale:      notify.LocaleZHCN,
			wantGlobal:  "全局",
			wantTestEvt: "测试推送",
			wantTestMsg: "这是一条测试推送",
			wantReject:  "本轮请求全部被拒绝（无成功，已拒绝 5 次）",
			wantAADSTS:  "客户端密钥错误",
		},
		{
			locale:      notify.LocaleZHTW,
			wantGlobal:  "全域",
			wantTestEvt: "測試通知",
			wantTestMsg: "這是一則測試通知",
			wantReject:  "本輪請求全部被拒絕（無成功，已拒絕 5 次）",
			wantAADSTS:  "用戶端密碼錯誤",
		},
		{
			locale:      notify.LocaleJA,
			wantGlobal:  "グローバル",
			wantTestEvt: "テスト通知",
			wantTestMsg: "これはテスト通知です",
			wantReject:  "このラウンドのリクエストがすべて拒否されました（成功 0 件、拒否 5 件）",
			wantAADSTS:  "クライアント シークレットが正しくありません",
		},
	}

	// hasReason reports whether the Bark body's reason line is exactly reason.
	hasReason := func(body, reason string) bool {
		return strings.Contains(body, ": "+reason+"\n")
	}

	for _, tc := range cases {
		t.Run(tc.locale, func(t *testing.T) {
			n := &notify.Notifier{
				BarkURL: srv.URL + "/bark",
				Locale:  tc.locale,
				HTTP:    srv.Client(),
			}

			// Global test notification (Account == "")
			gotBark = nil
			n.Send(context.Background(), notify.Event{
				Event:      notify.EventTest,
				Reason:     "fallback",
				ReasonCode: "test",
				Time:       ts,
			})
			if gotBark["title"] != "ms365-e5-renew: "+tc.wantGlobal+" "+tc.wantTestEvt ||
				!hasReason(gotBark["body"], tc.wantTestMsg) {
				t.Fatalf("bark global test = %+v", gotBark)
			}

			// all_rejected with rejected count
			gotBark = nil
			n.Send(context.Background(), notify.Event{
				Event:      notify.EventPaused,
				Account:    "main",
				Reason:     "fallback",
				ReasonCode: "all_rejected",
				Params:     map[string]any{"rejected": 5},
				Time:       ts,
			})
			if !hasReason(gotBark["body"], tc.wantReject) {
				t.Fatalf("all_rejected bark=%+v", gotBark)
			}

			// Known AADSTS code
			gotBark = nil
			n.Send(context.Background(), notify.Event{
				Event:      notify.EventResumeFailed,
				Account:    "backup",
				Reason:     "fallback",
				ReasonCode: "AADSTS7000215",
				Time:       ts,
			})
			if !strings.HasPrefix(gotBark["title"], "ms365-e5-renew: backup ") || !hasReason(gotBark["body"], tc.wantAADSTS) {
				t.Fatalf("AADSTS bark=%+v", gotBark)
			}
		})
	}
}

func TestNotifierLogsFailureWithoutLeakingURLSecrets(t *testing.T) {
	failSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		time.Sleep(100 * time.Millisecond)
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer failSrv.Close()

	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, nil))
	n := &notify.Notifier{
		BarkURL: failSrv.URL + "/TOP_SECRET_BARK_KEY",
		// The bot token is part of the Telegram request path.
		TelegramBotToken: "123456:TOP_SECRET_TELEGRAM_TOKEN",
		TelegramChatID:   "42",
		TelegramAPIURL:   failSrv.URL,
		HTTP:             failSrv.Client(),
		Logger:           logger,
		Timeout:          25 * time.Millisecond,
	}
	n.Send(context.Background(), notify.Event{
		Event:      notify.EventResumeFailed,
		Account:    "main",
		Reason:     "Auto-resume probe received no successful responses",
		ReasonCode: "probe_no_ok",
		Time:       time.Now(),
	})

	out := logs.String()
	if !strings.Contains(out, "notify send failed") {
		t.Fatalf("expected failure log, got: %s", out)
	}
	if strings.Count(out, "notify send failed") != 2 {
		t.Fatalf("expected 2 failure logs, got: %s", out)
	}
	if strings.Contains(out, "TOP_SECRET_BARK_KEY") || strings.Contains(out, "TOP_SECRET_TELEGRAM_TOKEN") {
		t.Fatalf("secret leaked in notification logs: %s", out)
	}
}
