// Package notify delivers pause and auto-resume events to Bark and Telegram.
package notify

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	// EventPaused is sent when an account is automatically paused.
	EventPaused = "paused"
	// EventResumed is sent when an automatic resume probe succeeds.
	EventResumed = "resumed"
	// EventResumeFailed is sent when an automatic resume probe fails.
	EventResumeFailed = "resume_failed"
	// EventTest is sent from the settings page. Event filters do not apply to it.
	EventTest = "test"
)

// DefaultTimeout bounds each outbound notification request.
const DefaultTimeout = 10 * time.Second

// Event is the notification payload. It never contains secrets or full usernames.
type Event struct {
	Event      string         `json:"event"`
	Account    string         `json:"account"`
	Reason     string         `json:"reason"`
	ReasonCode string         `json:"-"`
	Params     map[string]any `json:"-"`
	Time       time.Time      `json:"time"`
}

// Notifier delivers events to optional Bark and Telegram endpoints.
type Notifier struct {
	BarkURL string
	// Telegram is used when both the bot token and the chat ID are set.
	// TelegramAPIURL "" means DefaultTelegramAPIURL.
	TelegramBotToken string
	TelegramChatID   string
	TelegramAPIURL   string
	Locale           string
	HTTP             *http.Client
	Logger           *slog.Logger
	Timeout          time.Duration
}

// Enabled reports whether at least one notification target is configured.
func (n *Notifier) Enabled() bool {
	return n != nil && (n.BarkURL != "" || n.telegram())
}

func (n *Notifier) telegram() bool {
	return n.TelegramBotToken != "" && n.TelegramChatID != ""
}

// ChannelResult is the outcome of delivering one event to one channel.
type ChannelResult struct {
	Channel string `json:"channel"` // "bark" or "telegram"
	OK      bool   `json:"ok"`
	Status  int    `json:"status"` // 0 when no HTTP response
	Error   string `json:"error"`  // "" when OK; never contains the URL
	// Detail is the service's own error text when it returns one (Telegram's
	// "description"), else "".
	Detail string `json:"detail"`
}

// Send delivers ev to all configured channels. Failures are logged only.
func (n *Notifier) Send(ctx context.Context, ev Event) {
	n.Deliver(ctx, ev)
}

// Deliver sends ev to all configured channels and reports each channel's
// result: Bark, then Telegram. Failures are also logged.
func (n *Notifier) Deliver(ctx context.Context, ev Event) []ChannelResult {
	if !n.Enabled() {
		return nil
	}
	ev.Time = ev.Time.UTC().Truncate(time.Second)

	timeout := n.Timeout
	if timeout <= 0 {
		timeout = DefaultTimeout
	}
	client := n.HTTP
	if client == nil {
		client = http.DefaultClient
	}
	logger := n.Logger
	if logger == nil {
		logger = slog.Default()
	}

	locale := NormalizeLocale(n.Locale)
	account := renderAccount(locale, ev.Account)
	reason := renderReason(locale, ev.ReasonCode, ev.Params, ev.Reason)
	ts := ev.Time.Format(time.RFC3339)
	title := fmt.Sprintf("ms365-e5-renew: %s %s", account, eventLabel(locale, ev.Event))
	body := renderBarkBody(locale, ev.Event, account, reason, ts)

	var results []ChannelResult
	if n.BarkURL != "" {
		payload := struct {
			Title string `json:"title"`
			Body  string `json:"body"`
			Group string `json:"group"`
		}{
			Title: title,
			Body:  body,
			Group: "ms365-e5-renew",
		}
		results = append(results, n.postJSON(ctx, client, logger, timeout, ChannelBark, n.BarkURL, payload, ev))
	}

	if n.telegram() {
		api := strings.TrimRight(n.TelegramAPIURL, "/")
		if api == "" {
			api = DefaultTelegramAPIURL
		}
		payload := struct {
			ChatID string `json:"chat_id"`
			Text   string `json:"text"`
		}{
			ChatID: n.TelegramChatID,
			Text:   title + "\n\n" + body,
		}
		results = append(results, n.postJSON(ctx, client, logger, timeout, ChannelTelegram, api+"/bot"+n.TelegramBotToken+"/sendMessage", payload, ev))
	}
	return results
}

func (n *Notifier) postJSON(ctx context.Context, client *http.Client, logger *slog.Logger, timeout time.Duration, channel, target string, body any, ev Event) ChannelResult {
	res := ChannelResult{Channel: channel}
	data, err := json.Marshal(body)
	if err != nil {
		logger.Warn("notify marshal failed", "channel", channel, "event", ev.Event, "account", ev.Account, "err", err)
		res.Error = err.Error()
		return res
	}
	reqCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(reqCtx, http.MethodPost, target, bytes.NewReader(data))
	if err != nil {
		res.Error = sanitizeErr(err)
		logger.Warn("notify request failed", "channel", channel, "event", ev.Event, "account", ev.Account, "err", res.Error)
		return res
	}
	req.Header.Set("Content-Type", "application/json; charset=utf-8")
	resp, err := client.Do(req)
	if err != nil {
		res.Error = sanitizeErr(err)
		logger.Warn("notify send failed", "channel", channel, "event", ev.Event, "account", ev.Account, "err", res.Error)
		return res
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	res.Status = resp.StatusCode
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		res.Error = fmt.Sprintf("HTTP %d", resp.StatusCode)
		if channel == ChannelTelegram {
			// {"ok":false,"error_code":400,"description":"Bad Request: chat not found"}
			var tg struct {
				Description string `json:"description"`
			}
			if json.Unmarshal(respBody, &tg) == nil {
				res.Detail = tg.Description
			}
		}
		logger.Warn("notify non-2xx response", "channel", channel, "event", ev.Event, "account", ev.Account, "status", resp.StatusCode, "detail", res.Detail)
		return res
	}
	res.OK = true
	return res
}

// sanitizeErr removes URLs (which may contain Bark keys or Telegram bot
// tokens) from errors.
func sanitizeErr(err error) string {
	var ue *url.Error
	if errors.As(err, &ue) {
		return ue.Op + ": " + ue.Err.Error()
	}
	return err.Error()
}
