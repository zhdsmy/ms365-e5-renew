package graph

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

// AuthMode selects how an account obtains its token.
type AuthMode string

const (
	// AuthPassword signs in as the user (OAuth2 resource owner password
	// grant) and calls /me/... with delegated permissions.
	AuthPassword AuthMode = "password"
	// AuthClientSecret signs in as the application (client credentials) and
	// calls /users/<username>/... with application permissions.
	AuthClientSecret AuthMode = "client_secret"
)

// DefaultAuthority is the Microsoft identity platform host.
const DefaultAuthority = "https://login.microsoftonline.com"

const graphScope = "https://graph.microsoft.com/.default"

// Credentials identify one account. Secret is the password or client secret.
type Credentials struct {
	Mode     AuthMode
	Tenant   string
	ClientID string
	Username string
	Secret   string
}

// AuthError is a sign-in failure that does not fix itself, such as a wrong
// password or a missing consent. The account is paused when it occurs.
type AuthError struct {
	Code   string
	Reason string
}

func (e *AuthError) Error() string { return e.Code + ": " + e.Reason }

// TokenHTTPError reports a non-200 response from the token endpoint that is
// not a permanent AuthError (such as 5xx, 429, or an unmapped OAuth error).
type TokenHTTPError struct {
	Status     int
	OAuthError string
}

// Unavailable reports whether the token endpoint failed with 5xx or 429.
func (e *TokenHTTPError) Unavailable() bool {
	return e.Status >= 500 || e.Status == http.StatusTooManyRequests
}

func (e *TokenHTTPError) Error() string {
	if e.Unavailable() {
		return fmt.Sprintf("Sign-in service temporarily unavailable (HTTP %d)", e.Status)
	}
	if e.OAuthError != "" {
		return fmt.Sprintf("Sign-in endpoint returned an error (HTTP %d, %s)", e.Status, e.OAuthError)
	}
	return fmt.Sprintf("Sign-in endpoint returned an error (HTTP %d)", e.Status)
}

// permanentCodes maps AADSTS codes to their English fallback reasons.
var permanentCodes = map[int]string{
	50005:   "Conditional Access blocked sign-in on this platform",
	50034:   "Account does not exist in this tenant",
	50053:   "Account is locked",
	50055:   "Password has expired and must be changed",
	50057:   "Account is disabled",
	50076:   "Multi-factor authentication (MFA) is required for sign-in",
	50079:   "Multi-factor authentication (MFA) registration is required",
	50126:   "Incorrect username or password",
	50196:   "Too many sign-in requests; temporarily blocked",
	53003:   "Blocked by Conditional Access policy",
	65001:   "App lacks permission grant (admin consent required)",
	90002:   "Tenant not found",
	700016:  "App not found in this tenant",
	7000112: "Application is disabled",
	7000215: "Incorrect client secret",
	7000218: `App has not enabled "Allow public client flows"`,
	7000222: "Client secret has expired",
}

// TokenSource fetches and caches an access token for one account.
type TokenSource struct {
	Creds     Credentials
	HTTP      *http.Client
	Authority string
	Now       func() time.Time

	mu          sync.Mutex
	value       string
	expires     time.Time
	refreshErr  *AuthError
	failedToken string
}

func (s *TokenSource) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

// Invalidate drops the cached token and clears any sticky mid-round refresh error.
func (s *TokenSource) Invalidate() {
	s.mu.Lock()
	s.value = ""
	s.expires = time.Time{}
	s.refreshErr = nil
	s.failedToken = ""
	s.mu.Unlock()
}

// ResetRefreshError clears a sticky mid-round refresh AuthError so the next
// round can attempt sign-in again.
func (s *TokenSource) ResetRefreshError() {
	s.mu.Lock()
	s.refreshErr = nil
	s.failedToken = ""
	s.mu.Unlock()
}

// InvalidateIf drops the cached token only if it matches token, avoiding
// redundant refreshes when concurrent requests observe the same 401.
func (s *TokenSource) InvalidateIf(token string) {
	s.mu.Lock()
	if s.value == token {
		s.value = ""
		s.expires = time.Time{}
	}
	s.mu.Unlock()
}

// Token returns a cached token or signs in again. It returns *AuthError for
// permanent failures and a plain error for transient ones.
func (s *TokenSource) Token(ctx context.Context) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.refreshErr != nil {
		return "", s.refreshErr
	}
	if s.value != "" && s.expires.Sub(s.now()) > 5*time.Minute {
		return s.value, nil
	}
	return s.fetchLocked(ctx)
}

// Refresh replaces failedToken after a 401 response. Concurrent callers that
// observed the same failedToken reuse either the freshly obtained token or the
// permanent *AuthError without issuing duplicate sign-in requests.
func (s *TokenSource) Refresh(ctx context.Context, failedToken string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.refreshErr != nil && (failedToken == "" || s.failedToken == failedToken) {
		return "", s.refreshErr
	}
	if s.value != "" && s.value != failedToken && s.expires.Sub(s.now()) > 5*time.Minute {
		return s.value, nil
	}
	if s.value == failedToken {
		s.value = ""
		s.expires = time.Time{}
	}
	tok, err := s.fetchLocked(ctx)
	if err != nil {
		if ae, ok := err.(*AuthError); ok {
			s.refreshErr = ae
			s.failedToken = failedToken
		}
		return "", err
	}
	s.refreshErr = nil
	s.failedToken = ""
	return tok, nil
}

func (s *TokenSource) fetchLocked(ctx context.Context) (string, error) {
	if err := ctx.Err(); err != nil {
		return "", err
	}
	form := url.Values{"client_id": {s.Creds.ClientID}, "scope": {graphScope}}
	switch s.Creds.Mode {
	case AuthPassword:
		form.Set("grant_type", "password")
		form.Set("username", s.Creds.Username)
		form.Set("password", s.Creds.Secret)
	case AuthClientSecret:
		form.Set("grant_type", "client_credentials")
		form.Set("client_secret", s.Creds.Secret)
	default:
		return "", fmt.Errorf("unknown auth mode %q", s.Creds.Mode)
	}
	authority := s.Authority
	if authority == "" {
		authority = DefaultAuthority
	}
	endpoint := authority + "/" + url.PathEscape(s.Creds.Tenant) + "/oauth2/v2.0/token"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	httpClient := s.HTTP
	if httpClient == nil {
		httpClient = http.DefaultClient
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("token request: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", fmt.Errorf("token response: %w", err)
	}
	var tr struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
		Error       string `json:"error"`
		Codes       []int  `json:"error_codes"`
	}
	_ = json.Unmarshal(body, &tr)
	if resp.StatusCode == http.StatusOK && tr.AccessToken != "" {
		s.value = tr.AccessToken
		s.expires = s.now().Add(time.Duration(tr.ExpiresIn) * time.Second)
		return s.value, nil
	}
	return "", classifyTokenError(resp.StatusCode, tr.Error, tr.Codes)
}

func classifyTokenError(status int, code string, codes []int) error {
	for _, c := range codes {
		if reason, ok := permanentCodes[c]; ok {
			return &AuthError{Code: fmt.Sprintf("AADSTS%d", c), Reason: reason}
		}
	}
	if status >= 500 || status == http.StatusTooManyRequests {
		return &TokenHTTPError{Status: status, OAuthError: code}
	}
	switch code {
	case "invalid_grant", "invalid_client", "unauthorized_client", "invalid_request", "consent_required":
		label := code
		if len(codes) > 0 {
			label = fmt.Sprintf("AADSTS%d", codes[0])
		}
		return &AuthError{Code: label, Reason: fmt.Sprintf("Sign-in failed (%s)", label)}
	}
	return &TokenHTTPError{Status: status, OAuthError: code}
}
