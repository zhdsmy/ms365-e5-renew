package app

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/zhdsmy/ms365-e5-renew/internal/config"
	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
)

const (
	signInTestTimeout = 20 * time.Second
	maxUsernameLen    = 256
	maxSecretBytes    = 1024
)

var (
	nameRule   = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,31}$`)
	guidRule   = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
	tenantRule = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9.-]{0,253}$`)
)

// TransitKeyResponse is the payload of GET /api/transit-key.
type TransitKeyResponse struct {
	Kid       string `json:"kid"`
	PublicKey string `json:"public_key"`
}

// SealedSecret is a password or client secret encrypted by the browser.
type SealedSecret struct {
	Kid string `json:"kid"`
	Epk string `json:"epk"`
	IV  string `json:"iv"`
	CT  string `json:"ct"`
}

// AccountInput is the body of POST /api/accounts.
type AccountInput struct {
	Name     string        `json:"name"`
	Auth     string        `json:"auth"`
	Username string        `json:"username"`
	ClientID string        `json:"client_id"`
	Tenant   string        `json:"tenant"`
	Secret   *SealedSecret `json:"secret"`
}

// AccountUpdate is the body of PUT /api/accounts/{name}. A missing or null
// field keeps the stored value.
type AccountUpdate struct {
	Username *string       `json:"username"`
	ClientID *string       `json:"client_id"`
	Tenant   *string       `json:"tenant"`
	Secret   *SealedSecret `json:"secret"`
}

// SignInError is a failed sign-in test when an account is added or changed.
type SignInError struct {
	// Rejected is true when Microsoft refused the sign-in, and false when
	// the sign-in endpoint could not be reached or failed temporarily.
	Rejected bool
	Code     string
	Reason   string
	Params   map[string]any
}

func (e *SignInError) Error() string {
	if e.Rejected {
		// Codes without a known reason already carry the code.
		if strings.Contains(e.Reason, e.Code) {
			return e.Reason
		}
		return e.Code + ": " + e.Reason
	}
	return "Could not complete sign-in test (" + e.Reason + ")"
}

// accountConfig is one account's settings, with the secret decrypted.
type accountConfig struct {
	Name     string
	Auth     graph.AuthMode
	Username string
	ClientID string
	Tenant   string // "" uses the default for Auth
	Secret   string
}

func (a accountConfig) credentials() graph.Credentials {
	tenant := a.Tenant
	if tenant == "" {
		switch a.Auth {
		case graph.AuthPassword:
			tenant = "organizations"
		case graph.AuthClientSecret:
			_, tenant, _ = strings.Cut(a.Username, "@")
		}
	}
	return graph.Credentials{Mode: a.Auth, Tenant: tenant, ClientID: a.ClientID, Username: a.Username, Secret: a.Secret}
}

// validate checks every field except the name.
func (a accountConfig) validate() error {
	if a.Auth != graph.AuthPassword && a.Auth != graph.AuthClientSecret {
		return &InputError{
			Code:    "invalid_auth",
			Message: "Sign-in mode must be password or client_secret",
		}
	}
	if utf8.RuneCountInString(a.Username) > maxUsernameLen || strings.Count(a.Username, "@") != 1 ||
		strings.HasPrefix(a.Username, "@") || strings.HasSuffix(a.Username, "@") ||
		strings.IndexFunc(a.Username, unicode.IsSpace) >= 0 {
		return &InputError{
			Code:    "invalid_username",
			Message: "Sign-in name must be a work email address, e.g. renew@tenant.onmicrosoft.com",
		}
	}
	if !guidRule.MatchString(a.ClientID) {
		return &InputError{
			Code:    "invalid_client_id",
			Message: "Application (client) ID must be a GUID, e.g. 00000000-0000-0000-0000-000000000000",
		}
	}
	if a.Tenant != "" && !tenantRule.MatchString(a.Tenant) {
		return &InputError{
			Code:    "invalid_tenant",
			Message: "Tenant must be a tenant domain or directory (tenant) ID, or left blank",
		}
	}
	if strings.TrimSpace(a.Secret) == "" {
		return &InputError{
			Code:    "secret_empty",
			Message: "Password or client secret cannot be empty",
		}
	}
	if len(a.Secret) > maxSecretBytes {
		return &InputError{
			Code:    "secret_too_long",
			Message: fmt.Sprintf("Password or client secret cannot exceed %d bytes", maxSecretBytes),
			Params:  map[string]any{"limit": maxSecretBytes},
		}
	}
	return nil
}

// storedAccount is one account's settings as saved, with the secret sealed.
// The JSON tags are the format of accounts.json in earlier releases.
type storedAccount struct {
	Name     string         `json:"name"`
	Auth     graph.AuthMode `json:"auth"`
	Username string         `json:"username"`
	ClientID string         `json:"client_id"`
	Tenant   string         `json:"tenant"`
	Secret   string         `json:"secret"` // secretBox.seal output
}

func (s *Service) sealAccount(a accountConfig) storedAccount {
	return storedAccount{
		Name: a.Name, Auth: a.Auth, Username: a.Username,
		ClientID: a.ClientID, Tenant: a.Tenant, Secret: s.box.seal(a.Name, a.Secret),
	}
}

// TransitKey returns the payload of GET /api/transit-key.
func (s *Service) TransitKey() TransitKeyResponse {
	return s.transit.response()
}

// openSecret decrypts a secret sealed for name. Client secrets are trimmed;
// passwords are kept as typed.
func (s *Service) openSecret(sealed *SealedSecret, name string, auth graph.AuthMode) (string, error) {
	if sealed == nil {
		return "", &InputError{
			Code:    "secret_required",
			Message: "Password or client secret is required",
		}
	}
	secret, err := s.transit.open(*sealed, name)
	if err != nil {
		return "", err
	}
	if auth == graph.AuthClientSecret {
		secret = strings.TrimSpace(secret)
	}
	return secret, nil
}

// signInTest signs in once with cfg and returns the token source holding
// the new token.
func (s *Service) signInTest(ctx context.Context, cfg accountConfig) (*graph.TokenSource, error) {
	ts := s.newTokenSource(cfg)
	ctx, cancel := context.WithTimeout(ctx, signInTestTimeout)
	defer cancel()
	if _, err := ts.Token(ctx); err != nil {
		var ae *graph.AuthError
		if errors.As(err, &ae) {
			return nil, &SignInError{
				Rejected: true,
				Code:     ae.Code,
				Reason:   ae.Reason,
				Params:   map[string]any{"code": ae.Code},
			}
		}
		var he *graph.TokenHTTPError
		if errors.As(err, &he) {
			params := map[string]any{"status": he.Status}
			if he.Unavailable() {
				params["cause"] = "http_unavailable"
			} else {
				params["cause"] = "http_error"
				if he.OAuthError != "" {
					params["oauth_error"] = he.OAuthError
				}
			}
			return nil, &SignInError{Reason: he.Error(), Params: params}
		}
		cause := graph.ErrKind(err)
		return nil, &SignInError{
			Reason: sanitizeErr(err),
			Params: map[string]any{"cause": cause},
		}
	}
	return ts, nil
}

func (s *Service) newTokenSource(cfg accountConfig) *graph.TokenSource {
	return &graph.TokenSource{Creds: cfg.credentials(), HTTP: s.httpClient, Authority: s.authority, Now: s.nowFn}
}

func (s *Service) newRuntime(cfg accountConfig, ts *graph.TokenSource) *accountRuntime {
	return &accountRuntime{
		cfg:         cfg,
		maskedUser:  config.MaskUsername(cfg.Username),
		tokenSource: ts,
		days:        map[string]Counters{},
		rounds:      []Round{},
	}
}

// accountConfig returns the settings of the account name.
func (s *Service) accountConfig(name string) (accountConfig, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	acc, ok := s.byName[name]
	if !ok {
		return accountConfig{}, false
	}
	return acc.cfg, true
}

// soon returns a run time 1 to 5 seconds after now.
func (s *Service) soon(now time.Time) *time.Time {
	t := now.Add(time.Second + s.randDuration(4*time.Second)).UTC().Truncate(time.Second)
	return &t
}

// AddAccount signs in once with in, saves the account and schedules its
// first round within 10 seconds.
func (s *Service) AddAccount(ctx context.Context, in AccountInput) (AccountSummary, error) {
	if !nameRule.MatchString(in.Name) {
		return AccountSummary{}, &InputError{
			Code:    "invalid_account_name",
			Message: "Account name may use only lowercase letters, digits, - and _, starting with a letter or digit (max 32 characters)",
		}
	}
	cfg := accountConfig{
		Name:     in.Name,
		Auth:     graph.AuthMode(in.Auth),
		Username: strings.TrimSpace(in.Username),
		ClientID: strings.TrimSpace(in.ClientID),
		Tenant:   strings.TrimSpace(in.Tenant),
		Secret:   "-", // checked after decryption
	}
	if err := cfg.validate(); err != nil {
		return AccountSummary{}, err
	}

	s.manageMu.Lock()
	defer s.manageMu.Unlock()
	if s.hasAccount(cfg.Name) {
		return AccountSummary{}, &InputError{
			Code:    "account_exists",
			Message: "An account with this name already exists",
		}
	}
	secret, err := s.openSecret(in.Secret, cfg.Name, cfg.Auth)
	if err != nil {
		return AccountSummary{}, err
	}
	cfg.Secret = secret
	if err := cfg.validate(); err != nil {
		return AccountSummary{}, err
	}
	ts, err := s.signInTest(ctx, cfg)
	if err != nil {
		return AccountSummary{}, err
	}

	now := s.now()
	rt := s.newRuntime(cfg, ts)
	rt.nextRunAt = s.soon(now)
	s.saveMu.Lock()
	err = s.store.insertAccount(s.sealAccount(cfg), stateLocked(rt))
	if err == nil {
		s.mu.Lock()
		s.accounts = append(s.accounts, rt)
		s.byName[cfg.Name] = rt
		s.mu.Unlock()
	}
	s.saveMu.Unlock()
	if err != nil {
		return AccountSummary{}, fmt.Errorf("save account: %w", err)
	}
	s.mu.Lock()
	summary := s.accountSummaryLocked(rt, now.In(s.loc).Format("2006-01-02"))
	s.mu.Unlock()
	s.wake()
	s.logger.Info("account added", "account", cfg.Name, "auth", string(cfg.Auth))
	return summary, nil
}

// UpdateAccount signs in once with the merged settings and saves them. A
// running round is canceled, an automatic pause is cleared, and the next
// round runs within 10 seconds unless the account is paused manually.
func (s *Service) UpdateAccount(ctx context.Context, name string, u AccountUpdate) (AccountSummary, error) {
	if u.Username == nil && u.ClientID == nil && u.Tenant == nil && u.Secret == nil {
		return AccountSummary{}, &InputError{
			Code:    "no_changes",
			Message: "No fields to update",
		}
	}

	s.manageMu.Lock()
	defer s.manageMu.Unlock()
	cfg, ok := s.accountConfig(name)
	if !ok {
		return AccountSummary{}, ErrNotFound
	}
	if u.Username != nil {
		cfg.Username = strings.TrimSpace(*u.Username)
	}
	if u.ClientID != nil {
		cfg.ClientID = strings.TrimSpace(*u.ClientID)
	}
	if u.Tenant != nil {
		cfg.Tenant = strings.TrimSpace(*u.Tenant)
	}
	if u.Secret != nil {
		secret, err := s.openSecret(u.Secret, name, cfg.Auth)
		if err != nil {
			return AccountSummary{}, err
		}
		cfg.Secret = secret
	}
	if err := cfg.validate(); err != nil {
		return AccountSummary{}, err
	}
	ts, err := s.signInTest(ctx, cfg)
	if err != nil {
		return AccountSummary{}, err
	}
	if err := s.store.updateAccountSettings(s.sealAccount(cfg)); err != nil {
		return AccountSummary{}, fmt.Errorf("save account: %w", err)
	}

	now := s.now()
	s.mu.Lock()
	acc := s.byName[name]
	acc.cfg = cfg
	acc.maskedUser = config.MaskUsername(cfg.Username)
	acc.tokenSource = ts
	switch {
	case acc.pause != nil && acc.pause.Code == PauseCodeManual:
		// Keep the operator's pause.
	case acc.running:
		// The round uses the old settings: drop it and run again soon.
		acc.manualActionDuringRun = "resume"
		acc.probing = false
		acc.probePrevPause = nil
		acc.probePrevN = 0
		acc.roundCanceled.Store(true)
		acc.roundCancel()
	default:
		acc.pause = nil
		acc.autoPauseCount = 0
		acc.nextRunAt = s.soon(now)
	}
	summary := s.accountSummaryLocked(acc, now.In(s.loc).Format("2006-01-02"))
	s.mu.Unlock()

	if err := s.persistAccount(acc); err != nil {
		s.logger.Error("persist state after changing account failed", "account", name, "err", err)
	}
	s.wake()
	s.logger.Info("account changed", "account", name)
	return summary, nil
}

// DeleteAccount cancels a running round and removes the account with its
// state, history and notification override.
func (s *Service) DeleteAccount(name string) error {
	s.manageMu.Lock()
	defer s.manageMu.Unlock()
	s.notifyMu.Lock()
	defer s.notifyMu.Unlock()
	s.saveMu.Lock()
	defer s.saveMu.Unlock()
	if !s.hasAccount(name) {
		return ErrNotFound
	}
	// Rounds, day counters and the notification override go with the
	// account (ON DELETE CASCADE).
	if err := s.store.deleteAccount(name); err != nil {
		return fmt.Errorf("delete account: %w", err)
	}

	s.mu.Lock()
	acc := s.byName[name]
	delete(s.byName, name)
	s.accounts = slices.DeleteFunc(s.accounts, func(a *accountRuntime) bool { return a == acc })
	if acc.running {
		acc.roundCanceled.Store(true)
		acc.roundCancel()
	}
	s.mu.Unlock()

	if _, ok := s.notifySet.Accounts[name]; ok {
		next := s.notifySet.Clone()
		delete(next.Accounts, name)
		s.notifySet = next
	}
	s.logger.Info("account deleted", "account", name)
	return nil
}
