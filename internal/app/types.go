// Package app implements the core renewal scheduler, pause/auto-resume logic,
// atomic state persistence, and read/control methods for the HTTP API.
package app

import (
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"time"
)

// Sentinel errors returned by Service control methods.
var (
	ErrNotFound = errors.New("account not found")
	ErrBusy     = errors.New("account round already running")
	ErrPaused   = errors.New("account is paused")
)

const (
	// StateIdle means the account is active and waiting for its next scheduled round.
	StateIdle = "idle"
	// StateRunning means a renewal round is currently executing for the account.
	StateRunning = "running"
	// StatePaused means the account is paused (automatically or manually).
	StatePaused = "paused"

	// PauseCodeManual is the pause code set by operator manual pause.
	PauseCodeManual = "manual"
	// PauseCodeAllRejected is the pause code when a round gets 0 OK and >= 3 Rejected.
	PauseCodeAllRejected = "all_rejected"
	// PauseCodeProbeNoOK is the fallback pause code when an auto-resume probe gets 0 OK.
	PauseCodeProbeNoOK = "probe_no_ok"
)

// UTCTime formats timestamps as RFC 3339 in UTC with whole-second precision.
type UTCTime struct {
	time.Time
}

// UTC constructs a UTCTime truncated to whole seconds in UTC.
func UTC(t time.Time) UTCTime {
	return UTCTime{Time: t.UTC().Truncate(time.Second)}
}

// UTCPtr returns a pointer to a UTC-truncated copy of t, or nil when t is nil.
func UTCPtr(t *time.Time) *UTCTime {
	if t == nil {
		return nil
	}
	u := UTC(*t)
	return &u
}

// MarshalJSON implements json.Marshaler.
func (t UTCTime) MarshalJSON() ([]byte, error) {
	return []byte(`"` + t.UTC().Format(time.RFC3339) + `"`), nil
}

// UnmarshalJSON implements json.Unmarshaler.
func (t *UTCTime) UnmarshalJSON(data []byte) error {
	if string(data) == "null" {
		return nil
	}
	var s string
	if err := json.Unmarshal(data, &s); err != nil {
		return err
	}
	parsed, err := time.Parse(time.RFC3339, s)
	if err != nil {
		parsed, err = time.Parse(time.RFC3339Nano, s)
		if err != nil {
			return fmt.Errorf("invalid RFC3339 timestamp %q: %w", s, err)
		}
	}
	t.Time = parsed.UTC()
	return nil
}

// Counters aggregates round and request outcomes for a calendar day.
type Counters struct {
	Rounds    int `json:"rounds"`
	Requests  int `json:"requests"`
	OK        int `json:"ok"`
	Rejected  int `json:"rejected"`
	Transient int `json:"transient"`
}

func (c *Counters) add(other Counters) {
	c.Rounds += other.Rounds
	c.Requests += other.Requests
	c.OK += other.OK
	c.Rejected += other.Rejected
	c.Transient += other.Transient
}

// TokenError describes a sign-in failure during a round.
type TokenError struct {
	Code   string         `json:"code"`
	Reason string         `json:"reason"`
	Params map[string]any `json:"params,omitempty"`
}

// Pause describes why an account is paused and when it will automatically retry.
type Pause struct {
	Code         string         `json:"code"`
	Reason       string         `json:"reason"`
	Params       map[string]any `json:"params,omitempty"`
	Since        UTCTime        `json:"since"`
	AutoResumeAt *UTCTime       `json:"auto_resume_at"`
}

func (p *Pause) clone() *Pause {
	if p == nil {
		return nil
	}
	cp := *p
	if p.Params != nil {
		cp.Params = maps.Clone(p.Params)
	}
	if p.AutoResumeAt != nil {
		u := *p.AutoResumeAt
		cp.AutoResumeAt = &u
	}
	return &cp
}

// RoundSummary summarizes one completed renewal round.
type RoundSummary struct {
	ID         int         `json:"id"`
	StartedAt  UTCTime     `json:"started_at"`
	FinishedAt UTCTime     `json:"finished_at"`
	Requests   int         `json:"requests"`
	OK         int         `json:"ok"`
	Rejected   int         `json:"rejected"`
	Transient  int         `json:"transient"`
	TokenError *TokenError `json:"token_error"`
}

func (r RoundSummary) clone() RoundSummary {
	cp := r
	if r.TokenError != nil {
		te := *r.TokenError
		if r.TokenError.Params != nil {
			te.Params = maps.Clone(r.TokenError.Params)
		}
		cp.TokenError = &te
	}
	return cp
}

// Result is one Microsoft Graph call outcome inside a round.
// It names the endpoint by its catalog ID and never by its path.
type Result struct {
	Endpoint   int    `json:"endpoint"`
	Permission string `json:"permission"`
	Method     string `json:"method"`
	Status     int    `json:"status"`
	Outcome    string `json:"outcome"`
	Code       string `json:"code"`
	ElapsedMs  int64  `json:"elapsed_ms"`
}

// Round is a RoundSummary together with its per-request results.
type Round struct {
	RoundSummary
	Results []Result `json:"results"`
}

func (r Round) clone() Round {
	cp := Round{
		RoundSummary: r.RoundSummary.clone(),
		Results:      make([]Result, len(r.Results)),
	}
	copy(cp.Results, r.Results)
	return cp
}

// AccountSummary is the overview and action response view of one account.
type AccountSummary struct {
	Name      string        `json:"name"`
	Username  string        `json:"username"`
	Auth      string        `json:"auth"`
	State     string        `json:"state"`
	NextRunAt *UTCTime      `json:"next_run_at"`
	LastRound *RoundSummary `json:"last_round"`
	Pause     *Pause        `json:"pause"`
	Today     Counters      `json:"today"`
}

// EndpointStat aggregates calls to one endpoint across retained rounds.
type EndpointStat struct {
	Endpoint   int      `json:"endpoint"`
	Permission string   `json:"permission"`
	Method     string   `json:"method"`
	Calls      int      `json:"calls"`
	OK         int      `json:"ok"`
	Rejected   int      `json:"rejected"`
	Transient  int      `json:"transient"`
	AvgMs      int64    `json:"avg_ms"`
	LastStatus int      `json:"last_status"`
	LastCode   string   `json:"last_code"`
	LastAt     *UTCTime `json:"last_at"`
}

// HealthResponse is the payload of GET /api/health.
type HealthResponse struct {
	OK           bool   `json:"ok"`
	Version      string `json:"version"`
	Commit       string `json:"commit"`
	AuthRequired bool   `json:"auth_required"`
}

// OverviewResponse is the payload of GET /api/overview.
type OverviewResponse struct {
	Version   string           `json:"version"`
	Commit    string           `json:"commit"`
	StartedAt UTCTime          `json:"started_at"`
	Now       UTCTime          `json:"now"`
	Timezone  string           `json:"timezone"`
	Today     Counters         `json:"today"`
	Yesterday Counters         `json:"yesterday"`
	Accounts  []AccountSummary `json:"accounts"`
}

// AccountDetailResponse is the payload of GET /api/accounts/{name}.
type AccountDetailResponse struct {
	Account       AccountSummary `json:"account"`
	LastRound     *Round         `json:"last_round"`
	RecentRounds  []RoundSummary `json:"recent_rounds"`
	EndpointStats []EndpointStat `json:"endpoint_stats"`
}

// EndpointsResponse is the payload of GET /api/endpoints. It describes the
// compiled endpoint catalog without listing its paths.
type EndpointsResponse struct {
	// Source is graph.CatalogPrivate or graph.CatalogExample.
	Source      string              `json:"source"`
	Counts      EndpointCounts      `json:"counts"`
	Permissions EndpointPermissions `json:"permissions"`
}

// EndpointCounts is the number of endpoints each sign-in mode calls from.
type EndpointCounts struct {
	Password     int `json:"password"`
	ClientSecret int `json:"client_secret"`
}

// EndpointPermissions lists the Graph permissions each sign-in mode needs:
// delegated for password, application for client_secret.
type EndpointPermissions struct {
	Password     []string `json:"password"`
	ClientSecret []string `json:"client_secret"`
}

// ErrorResponse is the JSON error body defined by docs/api.md.
type ErrorResponse struct {
	Error   string         `json:"error"`
	Message string         `json:"message"`
	Params  map[string]any `json:"params,omitempty"`
}
