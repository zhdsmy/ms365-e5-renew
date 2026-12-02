package notify

import (
	"errors"
	"fmt"
	"maps"
	"net/url"
	"regexp"
)

// Account override modes.
const (
	ModeInherit = "inherit" // use the global target
	ModeOff     = "off"     // send nothing for this account
	ModeCustom  = "custom"  // use the account's own target
)

// Supported notification languages (matches web/src/i18n/locales.ts).
const (
	LocaleEN   = "en"
	LocaleZHCN = "zh-CN"
	LocaleZHTW = "zh-TW"
	LocaleJA   = "ja"

	DefaultLocale = LocaleEN
)

// SettingsVersion is the schema version of Settings. notify.json of earlier
// releases was written with it.
const SettingsVersion = 1

// ValidLocale reports whether locale is one of the supported push languages.
func ValidLocale(locale string) bool {
	switch locale {
	case LocaleEN, LocaleZHCN, LocaleZHTW, LocaleJA:
		return true
	default:
		return false
	}
}

// NormalizeLocale returns locale when supported, otherwise DefaultLocale.
func NormalizeLocale(locale string) string {
	if ValidLocale(locale) {
		return locale
	}
	return DefaultLocale
}

// Events selects which events a target receives.
type Events struct {
	Paused       bool `json:"paused"`
	Resumed      bool `json:"resumed"`
	ResumeFailed bool `json:"resume_failed"`
}

// AllEvents enables every event.
func AllEvents() Events {
	return Events{Paused: true, Resumed: true, ResumeFailed: true}
}

// Has reports whether ev is enabled. EventTest is always enabled.
func (e Events) Has(ev string) bool {
	switch ev {
	case EventPaused:
		return e.Paused
	case EventResumed:
		return e.Resumed
	case EventResumeFailed:
		return e.ResumeFailed
	case EventTest:
		return true
	default:
		return false
	}
}

// Target is a set of channels with an event filter.
type Target struct {
	BarkURL string `json:"bark_url"`
	// Telegram needs both the bot token and the chat ID. TelegramAPIURL
	// replaces DefaultTelegramAPIURL, for servers that reach Telegram
	// through a reverse proxy.
	TelegramBotToken string `json:"telegram_bot_token,omitempty"`
	TelegramChatID   string `json:"telegram_chat_id,omitempty"`
	TelegramAPIURL   string `json:"telegram_api_url,omitempty"`
	// A channel that is switched off keeps its settings but receives nothing.
	BarkDisabled     bool   `json:"bark_disabled,omitempty"`
	TelegramDisabled bool   `json:"telegram_disabled,omitempty"`
	Events           Events `json:"events"`
}

// Channel names, as used in ChannelResult and in test requests.
const (
	ChannelBark     = "bark"
	ChannelTelegram = "telegram"
)

// Active returns t without the channels that are switched off.
func (t Target) Active() Target {
	if t.BarkDisabled {
		t.BarkURL = ""
	}
	if t.TelegramDisabled {
		t.TelegramBotToken, t.TelegramChatID, t.TelegramAPIURL = "", "", ""
	}
	return t
}

// Only returns t with only the named channel, switched on or off. ok is false
// for an unknown channel name.
func (t Target) Only(channel string) (only Target, ok bool) {
	only.Events = t.Events
	switch channel {
	case ChannelBark:
		only.BarkURL = t.BarkURL
	case ChannelTelegram:
		only.TelegramBotToken = t.TelegramBotToken
		only.TelegramChatID = t.TelegramChatID
		only.TelegramAPIURL = t.TelegramAPIURL
	default:
		return Target{}, false
	}
	return only, true
}

// HasChannel reports whether at least one channel is set.
func (t Target) HasChannel() bool {
	return t.BarkURL != "" || t.HasTelegram()
}

// HasTelegram reports whether the Telegram bot token and chat ID are set.
func (t Target) HasTelegram() bool {
	return t.TelegramBotToken != "" && t.TelegramChatID != ""
}

// Validate checks that the Bark URL and the Telegram API address, when set,
// are http(s) URLs and that the Telegram fields are well formed and complete.
func (t Target) Validate() error {
	if t.BarkURL != "" {
		if err := ValidateURL(t.BarkURL); err != nil {
			return fmt.Errorf("bark_url: %w", err)
		}
	}
	if t.TelegramBotToken != "" && !ValidTelegramToken(t.TelegramBotToken) {
		return errors.New("telegram_bot_token: must look like 123456789:ABC-def")
	}
	if t.TelegramChatID != "" && !ValidTelegramChatID(t.TelegramChatID) {
		return errors.New("telegram_chat_id: must be a numeric chat ID or @username")
	}
	if (t.TelegramBotToken == "") != (t.TelegramChatID == "") {
		return errors.New("telegram: the bot token and the chat ID are both required")
	}
	if t.TelegramAPIURL != "" {
		if err := ValidateURL(t.TelegramAPIURL); err != nil {
			return fmt.Errorf("telegram_api_url: %w", err)
		}
	}
	return nil
}

// DefaultTelegramAPIURL is the Telegram Bot API used when a target sets no
// API address.
const DefaultTelegramAPIURL = "https://api.telegram.org"

var (
	telegramTokenRe  = regexp.MustCompile(`^[0-9]+:[A-Za-z0-9_-]+$`)
	telegramChatIDRe = regexp.MustCompile(`^(-?[0-9]+|@[A-Za-z][A-Za-z0-9_]{3,31})$`)
)

// ValidTelegramToken reports whether s looks like a bot token from @BotFather.
func ValidTelegramToken(s string) bool { return telegramTokenRe.MatchString(s) }

// ValidTelegramChatID reports whether s is a numeric chat ID (negative for
// groups and channels) or a public @username.
func ValidTelegramChatID(s string) bool { return telegramChatIDRe.MatchString(s) }

// TokenHint shows the last 4 characters of a secret token, or "" when it is
// too short to hide the rest.
func TokenHint(token string) string {
	r := []rune(token)
	if len(r) < 12 {
		return ""
	}
	return "…" + string(r[len(r)-4:])
}

// Override is one account's notification choice. Target is kept when Mode is
// not custom, so switching back to custom restores it.
type Override struct {
	Mode   string `json:"mode"`
	Target Target `json:"target"`
}

// Settings is the notification configuration saved through the web UI.
type Settings struct {
	Version  int                 `json:"version"`
	Locale   string              `json:"locale,omitempty"`
	Global   Target              `json:"global"`
	Accounts map[string]Override `json:"accounts"`
}

// Effective returns the target for account, and false when the account's
// notifications are off. Accounts without an override use the global target.
func (s Settings) Effective(account string) (Target, bool) {
	o, ok := s.Accounts[account]
	if !ok {
		return s.Global, true
	}
	switch o.Mode {
	case ModeOff:
		return Target{}, false
	case ModeCustom:
		return o.Target, true
	default:
		return s.Global, true
	}
}

// Validate checks the schema version, locale, modes and URLs.
func (s Settings) Validate() error {
	if s.Version != SettingsVersion {
		return fmt.Errorf("unsupported notify settings version %d (want %d)", s.Version, SettingsVersion)
	}
	if s.Locale != "" && !ValidLocale(s.Locale) {
		return fmt.Errorf("locale: unsupported locale %q", s.Locale)
	}
	if err := s.Global.Validate(); err != nil {
		return fmt.Errorf("global.%w", err)
	}
	for name, o := range s.Accounts {
		if !ValidMode(o.Mode) {
			return fmt.Errorf("accounts.%s.mode: unknown mode %q", name, o.Mode)
		}
		if err := o.Target.Validate(); err != nil {
			return fmt.Errorf("accounts.%s.%w", name, err)
		}
	}
	return nil
}

// Clone returns a copy that shares no map with s.
func (s Settings) Clone() Settings {
	s.Accounts = maps.Clone(s.Accounts)
	if s.Accounts == nil {
		s.Accounts = map[string]Override{}
	}
	return s
}

// ValidMode reports whether mode is a known override mode.
func ValidMode(mode string) bool {
	return mode == ModeInherit || mode == ModeOff || mode == ModeCustom
}

// ValidateURL checks that raw is an http or https URL with a host.
func ValidateURL(raw string) error {
	u, err := url.Parse(raw)
	if err != nil {
		return err
	}
	if (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return errors.New("must be an http or https URL with a host")
	}
	return nil
}

// Hint describes a channel URL without revealing its secret part: the host,
// plus the last 4 characters when the rest of the URL is long enough to hide.
func Hint(raw string) string {
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" {
		return ""
	}
	if len(u.RequestURI()) <= 8 {
		return u.Host
	}
	r := []rune(raw)
	return u.Host + "/…" + string(r[len(r)-4:])
}
