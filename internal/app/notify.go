package app

import (
	"context"
	"fmt"
	"strings"

	"github.com/zhdsmy/ms365-e5-renew/internal/config"
	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

// Values of NotifySettingsResponse.Source.
const (
	NotifySourceConfig = "config" // not saved in the web UI yet; values come from the config file
	NotifySourceSaved  = "saved"  // values were saved in the web UI
)

// InputError reports a request the caller can fix. Code is a stable API error
// code and Message is English fallback text.
type InputError struct {
	Code    string
	Message string
	Params  map[string]any
}

func (e *InputError) Error() string { return e.Message }

// SecretURL describes a stored channel URL without revealing it.
type SecretURL struct {
	Set  bool   `json:"set"`
	Hint string `json:"hint"`
	// Enabled is false when the channel is switched off. It keeps its URL
	// but receives nothing.
	Enabled bool `json:"enabled"`
}

// NotifyTarget is a notification target as shown by the API.
type NotifyTarget struct {
	Bark     SecretURL     `json:"bark"`
	Telegram TelegramView  `json:"telegram"`
	Events   notify.Events `json:"events"`
}

// TelegramView is a Telegram channel as shown by the API. The bot token is
// never returned; the chat ID and API address are not secrets.
type TelegramView struct {
	Set       bool   `json:"set"` // bot token and chat ID are saved
	TokenHint string `json:"token_hint"`
	ChatID    string `json:"chat_id"`
	APIURL    string `json:"api_url"` // "" means https://api.telegram.org
	Enabled   bool   `json:"enabled"` // false when switched off
}

// AccountNotify is one account's notification override as shown by the API.
type AccountNotify struct {
	Name   string       `json:"name"`
	Mode   string       `json:"mode"`
	Target NotifyTarget `json:"target"`
}

// NotifySettingsResponse is the payload of GET /api/notify and of both notify PUT routes.
type NotifySettingsResponse struct {
	Source   string          `json:"source"`
	Locale   string          `json:"locale"`
	Global   NotifyTarget    `json:"global"`
	Accounts []AccountNotify `json:"accounts"`
}

// NotifyTestResponse is the payload of POST /api/notify/test.
type NotifyTestResponse struct {
	Results []notify.ChannelResult `json:"results"`
}

// NotifyUpdate updates a target's channels, channel switches and event
// switches. A missing or null field keeps the stored value; an empty string
// clears it. Clearing a channel also switches it back on.
type NotifyUpdate struct {
	BarkURL          *string        `json:"bark_url"`
	TelegramBotToken *string        `json:"telegram_bot_token"`
	TelegramChatID   *string        `json:"telegram_chat_id"`
	TelegramAPIURL   *string        `json:"telegram_api_url"`
	BarkEnabled      *bool          `json:"bark_enabled"`
	TelegramEnabled  *bool          `json:"telegram_enabled"`
	Events           *notify.Events `json:"events"`
}

// NotifyTestRequest is the body of POST /api/notify/test. The NotifyUpdate
// fields are unsaved edits applied on top of the saved target for this test
// only; nothing is saved.
type NotifyTestRequest struct {
	Account string `json:"account"` // "" tests the global target
	// Channel "" tests every channel that is switched on; "bark" or
	// "telegram" tests only that channel, even when it is switched off.
	Channel string `json:"channel"`
	NotifyUpdate
}

// GlobalNotifyUpdate is the body of PUT /api/notify.
type GlobalNotifyUpdate struct {
	NotifyUpdate
	Locale *string `json:"locale"`
}

// AccountNotifyUpdate is the body of PUT /api/accounts/{name}/notify.
type AccountNotifyUpdate struct {
	Mode string `json:"mode"`
	NotifyUpdate
}

// defaultNotifySettings is used until the settings are saved in the web UI:
// the global target comes from the config file's notify block with every
// event enabled.
func defaultNotifySettings(fallback config.Notify) notify.Settings {
	return notify.Settings{
		Version: notify.SettingsVersion,
		Locale:  notify.DefaultLocale,
		Global: notify.Target{
			BarkURL: fallback.BarkURL,
			Events:  notify.AllEvents(),
		},
		Accounts: map[string]notify.Override{},
	}
}

// hasAccount reports whether the account name exists.
func (s *Service) hasAccount(name string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, ok := s.byName[name]
	return ok
}

// NotifySettings returns the notification settings without channel URLs.
func (s *Service) NotifySettings() NotifySettingsResponse {
	s.notifyMu.Lock()
	defer s.notifyMu.Unlock()
	return s.notifyResponseLocked()
}

// UpdateGlobalNotify applies u to the global target and push language, and saves the settings.
func (s *Service) UpdateGlobalNotify(u GlobalNotifyUpdate) (NotifySettingsResponse, error) {
	return s.updateNotify(func(set *notify.Settings) error {
		if u.Locale != nil {
			loc := strings.TrimSpace(*u.Locale)
			if !notify.ValidLocale(loc) {
				return &InputError{
					Code:    "invalid_notify_locale",
					Message: "Unsupported notification language",
				}
			}
			set.Locale = loc
		}
		return applyNotifyUpdate(&set.Global, u.NotifyUpdate)
	})
}

// UpdateAccountNotify sets an account's override mode, applies u to the
// account's own target, and saves the settings.
func (s *Service) UpdateAccountNotify(name string, u AccountNotifyUpdate) (NotifySettingsResponse, error) {
	if !s.hasAccount(name) {
		return NotifySettingsResponse{}, ErrNotFound
	}
	if !notify.ValidMode(u.Mode) {
		return NotifySettingsResponse{}, &InputError{
			Code:    "invalid_notify_mode",
			Message: "Notification mode must be inherit, off, or custom",
		}
	}
	return s.updateNotify(func(set *notify.Settings) error {
		// Checked again under notifyMu so that a concurrent DeleteAccount,
		// which drops the override after removing the account, wins.
		if !s.hasAccount(name) {
			return ErrNotFound
		}
		o := set.Accounts[name]
		o.Mode = u.Mode
		if err := applyNotifyUpdate(&o.Target, u.NotifyUpdate); err != nil {
			return err
		}
		set.Accounts[name] = o
		return nil
	})
}

// TestNotify sends a test event to the global target, or to the effective
// target of req.Account, with req's unsaved edits applied on top of the saved
// target. Event filters do not apply and nothing is saved.
func (s *Service) TestNotify(ctx context.Context, req NotifyTestRequest) (NotifyTestResponse, error) {
	if req.Channel != "" {
		if _, ok := (notify.Target{}).Only(req.Channel); !ok {
			return NotifyTestResponse{}, &InputError{
				Code:    "invalid_notify_channel",
				Message: "Channel must be bark or telegram",
			}
		}
	}
	if req.Account != "" && !s.hasAccount(req.Account) {
		return NotifyTestResponse{}, ErrNotFound
	}
	s.notifyMu.Lock()
	set := s.notifySet.Clone()
	s.notifyMu.Unlock()
	locale := notify.NormalizeLocale(set.Locale)

	target, edit := set.Global, true
	if req.Account != "" {
		o, ok := set.Accounts[req.Account]
		if !ok {
			o.Mode = notify.ModeInherit
		}
		switch o.Mode {
		case notify.ModeOff:
			return NotifyTestResponse{}, &InputError{
				Code:    "notify_disabled",
				Message: "Notifications are turned off for this account",
			}
		case notify.ModeCustom:
			target = o.Target
		default:
			// Inherit: the saved global target; the edits are the account's own.
			edit = false
		}
	}
	if edit {
		if err := applyNotifyUpdate(&target, req.NotifyUpdate); err != nil {
			return NotifyTestResponse{}, err
		}
	}
	if req.Channel == "" {
		target = target.Active()
	} else {
		target, _ = target.Only(req.Channel)
	}
	if !target.HasChannel() {
		return NotifyTestResponse{}, &InputError{
			Code:    "notify_no_channel",
			Message: "No notification channel is configured",
		}
	}
	results := s.notifierFor(target, locale).Deliver(ctx, notify.Event{
		Event:      notify.EventTest,
		Account:    req.Account,
		ReasonCode: "test",
		Reason:     "This is a test notification",
		Time:       s.now(),
	})
	return NotifyTestResponse{Results: results}, nil
}

// sendNotify delivers ev to the account's effective target if it wants ev.
func (s *Service) sendNotify(ctx context.Context, ev notify.Event) {
	s.notifyMu.Lock()
	target, on := s.notifySet.Effective(ev.Account)
	locale := notify.NormalizeLocale(s.notifySet.Locale)
	s.notifyMu.Unlock()
	if !on || !target.Events.Has(ev.Event) {
		return
	}
	s.notifierFor(target.Active(), locale).Send(ctx, ev)
}

func (s *Service) notifierFor(t notify.Target, locale string) *notify.Notifier {
	return &notify.Notifier{
		BarkURL:          t.BarkURL,
		TelegramBotToken: t.TelegramBotToken,
		TelegramChatID:   t.TelegramChatID,
		TelegramAPIURL:   t.TelegramAPIURL,
		Locale:           locale,
		HTTP:             s.notifyClient,
		Logger:           s.logger,
	}
}

func (s *Service) updateNotify(apply func(*notify.Settings) error) (NotifySettingsResponse, error) {
	s.notifyMu.Lock()
	defer s.notifyMu.Unlock()
	next := s.notifySet.Clone()
	next.Locale = notify.NormalizeLocale(next.Locale)
	if err := apply(&next); err != nil {
		return NotifySettingsResponse{}, err
	}
	if err := s.store.saveNotify(next); err != nil {
		return NotifySettingsResponse{}, fmt.Errorf("save notify settings: %w", err)
	}
	s.notifySet, s.notifySaved = next, true
	return s.notifyResponseLocked(), nil
}

// notifyResponseLocked needs notifyMu. It takes mu (lock order notifyMu -> mu).
func (s *Service) notifyResponseLocked() NotifySettingsResponse {
	s.mu.Lock()
	defer s.mu.Unlock()
	resp := NotifySettingsResponse{
		Source:   NotifySourceConfig,
		Locale:   notify.NormalizeLocale(s.notifySet.Locale),
		Global:   notifyTargetView(s.notifySet.Global),
		Accounts: make([]AccountNotify, 0, len(s.accounts)),
	}
	if s.notifySaved {
		resp.Source = NotifySourceSaved
	}
	for _, acc := range s.accounts {
		o, ok := s.notifySet.Accounts[acc.cfg.Name]
		if !ok {
			o.Mode = notify.ModeInherit
		}
		resp.Accounts = append(resp.Accounts, AccountNotify{
			Name:   acc.cfg.Name,
			Mode:   o.Mode,
			Target: notifyTargetView(o.Target),
		})
	}
	return resp
}

func applyNotifyUpdate(t *notify.Target, u NotifyUpdate) error {
	if u.BarkURL != nil {
		v := strings.TrimSpace(*u.BarkURL)
		if v != "" && notify.ValidateURL(v) != nil {
			return &InputError{
				Code:    "invalid_bark_url",
				Message: "Bark URL must be an http or https URL with a host",
			}
		}
		t.BarkURL = v
	}
	if u.TelegramBotToken != nil {
		v := strings.TrimSpace(*u.TelegramBotToken)
		if v != "" && !notify.ValidTelegramToken(v) {
			return &InputError{
				Code:    "invalid_telegram_token",
				Message: "Telegram bot token must look like 123456789:ABC-def",
			}
		}
		t.TelegramBotToken = v
	}
	if u.TelegramChatID != nil {
		v := strings.TrimSpace(*u.TelegramChatID)
		if v != "" && !notify.ValidTelegramChatID(v) {
			return &InputError{
				Code:    "invalid_telegram_chat_id",
				Message: "Telegram chat ID must be a number or an @username",
			}
		}
		t.TelegramChatID = v
	}
	if u.TelegramAPIURL != nil {
		v := strings.TrimRight(strings.TrimSpace(*u.TelegramAPIURL), "/")
		if v != "" && notify.ValidateURL(v) != nil {
			return &InputError{
				Code:    "invalid_telegram_api_url",
				Message: "Telegram API address must be an http or https URL with a host",
			}
		}
		t.TelegramAPIURL = v
	}
	if (t.TelegramBotToken == "") != (t.TelegramChatID == "") {
		return &InputError{
			Code:    "telegram_incomplete",
			Message: "Telegram needs both a bot token and a chat ID",
		}
	}
	if u.BarkEnabled != nil {
		t.BarkDisabled = !*u.BarkEnabled
	}
	if u.TelegramEnabled != nil {
		t.TelegramDisabled = !*u.TelegramEnabled
	}
	// A channel that is set up again starts switched on.
	if t.BarkURL == "" {
		t.BarkDisabled = false
	}
	if !t.HasTelegram() {
		t.TelegramDisabled = false
	}
	if u.Events != nil {
		t.Events = *u.Events
	}
	return nil
}

func notifyTargetView(t notify.Target) NotifyTarget {
	return NotifyTarget{
		Bark: SecretURL{
			Set:     t.BarkURL != "",
			Hint:    notify.Hint(t.BarkURL),
			Enabled: !t.BarkDisabled,
		},
		Telegram: TelegramView{
			Set:       t.HasTelegram(),
			TokenHint: notify.TokenHint(t.TelegramBotToken),
			ChatID:    t.TelegramChatID,
			APIURL:    t.TelegramAPIURL,
			Enabled:   !t.TelegramDisabled,
		},
		Events: t.Events,
	}
}
