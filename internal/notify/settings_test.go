package notify_test

import (
	"strings"
	"testing"

	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

func TestSettingsEffectiveAndEvents(t *testing.T) {
	global := notify.Target{BarkURL: "https://api.day.app/global", Events: notify.AllEvents()}
	own := notify.Target{BarkURL: "https://api.day.app/own", Events: notify.Events{Paused: true}}
	s := notify.Settings{
		Version: notify.SettingsVersion,
		Global:  global,
		Accounts: map[string]notify.Override{
			"inherit": {Mode: notify.ModeInherit, Target: own},
			"off":     {Mode: notify.ModeOff, Target: own},
			"custom":  {Mode: notify.ModeCustom, Target: own},
		},
	}
	cases := []struct {
		account string
		want    notify.Target
		on      bool
	}{
		{"unlisted", global, true},
		{"inherit", global, true},
		{"off", notify.Target{}, false},
		{"custom", own, true},
	}
	for _, c := range cases {
		got, on := s.Effective(c.account)
		if got != c.want || on != c.on {
			t.Errorf("Effective(%q) = %+v, %v; want %+v, %v", c.account, got, on, c.want, c.on)
		}
	}

	if !own.Events.Has(notify.EventPaused) || own.Events.Has(notify.EventResumed) ||
		own.Events.Has(notify.EventResumeFailed) || !own.Events.Has(notify.EventTest) {
		t.Errorf("event filter wrong for %+v", own.Events)
	}

	if err := s.Validate(); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	bad := s.Clone()
	bad.Accounts["custom"] = notify.Override{Mode: "loud"}
	if bad.Validate() == nil {
		t.Error("unknown mode accepted")
	}
	if s.Accounts["custom"].Mode != notify.ModeCustom {
		t.Error("Clone shares the accounts map")
	}
	bad = s.Clone()
	bad.Global.BarkURL = "ftp://example.com/x"
	if bad.Validate() == nil {
		t.Error("ftp URL accepted")
	}
	bad = s.Clone()
	bad.Locale = "fr"
	if bad.Validate() == nil {
		t.Error("unsupported locale accepted")
	}
	for _, loc := range []string{"", notify.LocaleEN, notify.LocaleZHCN, notify.LocaleZHTW, notify.LocaleJA} {
		ok := s.Clone()
		ok.Locale = loc
		if err := ok.Validate(); err != nil {
			t.Errorf("valid locale %q rejected: %v", loc, err)
		}
	}
	if notify.ValidLocale("fr") || !notify.ValidLocale(notify.LocaleJA) {
		t.Error("ValidLocale mismatch")
	}
	if got := notify.NormalizeLocale("fr"); got != notify.DefaultLocale {
		t.Errorf("NormalizeLocale(fr) = %q, want %q", got, notify.DefaultLocale)
	}
	if got := notify.NormalizeLocale(notify.LocaleZHTW); got != notify.LocaleZHTW {
		t.Errorf("NormalizeLocale(zh-TW) = %q, want %q", got, notify.LocaleZHTW)
	}
}

func TestHintHidesSecrets(t *testing.T) {
	cases := map[string]string{
		"":                                     "",
		"://bad":                               "",
		"https://api.day.app/AbCdEfGh12345678": "api.day.app/…5678",
		"https://hooks.example.com/hook?token=SECRET_TOKEN_9f2": "hooks.example.com/…_9f2",
		"https://bark.local/k": "bark.local",
	}
	for raw, want := range cases {
		got := notify.Hint(raw)
		if got != want {
			t.Errorf("Hint(%q) = %q, want %q", raw, got, want)
		}
		if strings.Contains(got, "AbCdEf") || strings.Contains(got, "SECRET") {
			t.Errorf("Hint(%q) leaks the secret: %q", raw, got)
		}
	}
}

func TestTelegramValidation(t *testing.T) {
	for _, tc := range []struct {
		target notify.Target
		ok     bool
	}{
		{notify.Target{TelegramBotToken: "123456:ABC-def_ghi", TelegramChatID: "42"}, true},
		{notify.Target{TelegramBotToken: "123456:ABC-def_ghi", TelegramChatID: "-1001234567890"}, true},
		{notify.Target{TelegramBotToken: "123456:ABC-def_ghi", TelegramChatID: "@my_channel"}, true},
		{notify.Target{TelegramBotToken: "123456:ABC", TelegramChatID: "42", TelegramAPIURL: "https://tg.example.com"}, true},
		{notify.Target{TelegramBotToken: "123456:ABC"}, false},
		{notify.Target{TelegramChatID: "42"}, false},
		{notify.Target{TelegramBotToken: "ABC", TelegramChatID: "42"}, false},
		{notify.Target{TelegramBotToken: "123456:ABC", TelegramChatID: "my channel"}, false},
		{notify.Target{TelegramBotToken: "123456:ABC", TelegramChatID: "42", TelegramAPIURL: "tg.example.com"}, false},
	} {
		if err := tc.target.Validate(); (err == nil) != tc.ok {
			t.Errorf("Validate(%+v) = %v, want ok=%v", tc.target, err, tc.ok)
		}
	}
	if !(notify.Target{TelegramBotToken: "1:a", TelegramChatID: "1"}).HasChannel() {
		t.Error("a complete Telegram channel must count as a channel")
	}
	if got := notify.TokenHint("123456:SECRET_abcd"); got != "…abcd" {
		t.Errorf("TokenHint = %q", got)
	}
	if got := notify.TokenHint("1:short"); got != "" {
		t.Errorf("TokenHint(short) = %q", got)
	}
}

func TestTargetActiveAndOnly(t *testing.T) {
	full := notify.Target{
		BarkURL:          "https://bark.example/k",
		TelegramBotToken: "123456:abc",
		TelegramChatID:   "42",
		TelegramAPIURL:   "https://tg.example",
		TelegramDisabled: true,
		Events:           notify.Events{Paused: true},
	}
	active := full.Active()
	if active.BarkURL == "" || active.HasTelegram() || active.TelegramAPIURL != "" {
		t.Fatalf("Active() = %+v", active)
	}
	tg, ok := full.Only(notify.ChannelTelegram)
	if !ok || !tg.HasTelegram() || tg.TelegramAPIURL != "https://tg.example" || tg.BarkURL != "" || !tg.Events.Paused {
		t.Fatalf("Only(telegram) = %+v, %v", tg, ok)
	}
	if bark, ok := full.Only(notify.ChannelBark); !ok || bark.BarkURL == "" || bark.HasTelegram() {
		t.Fatalf("Only(bark) = %+v, %v", bark, ok)
	}
	if _, ok := full.Only("email"); ok {
		t.Fatal("Only(email) ok")
	}
}
