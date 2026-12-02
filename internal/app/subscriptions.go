package app

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
)

// Subscription is one subscription of the account's tenant, from Graph
// GET /directory/subscriptions.
type Subscription struct {
	SKU             string   `json:"sku"`
	Status          string   `json:"status"`
	IsTrial         bool     `json:"is_trial"`
	TotalLicenses   int      `json:"total_licenses"`
	CreatedAt       *UTCTime `json:"created_at"`
	NextLifecycleAt *UTCTime `json:"next_lifecycle_at"`
}

// QueryError says why a Graph lookup failed.
type QueryError struct {
	Code   string         `json:"code"`
	Reason string         `json:"reason"`
	Params map[string]any `json:"params,omitempty"`
}

// SubscriptionsResponse is the payload for GET and PUT
// /api/accounts/{name}/subscriptions.
type SubscriptionsResponse struct {
	Enabled       bool           `json:"enabled"`
	CheckedAt     *UTCTime       `json:"checked_at"`
	Subscriptions []Subscription `json:"subscriptions"`
	Error         *QueryError    `json:"error"`
}

// graphSubscription holds the fields of Graph's companySubscription that the
// API returns.
type graphSubscription struct {
	SKUPartNumber         string     `json:"skuPartNumber"`
	Status                string     `json:"status"`
	IsTrial               bool       `json:"isTrial"`
	TotalLicenses         int        `json:"totalLicenses"`
	CreatedDateTime       *time.Time `json:"createdDateTime"`
	NextLifecycleDateTime *time.Time `json:"nextLifecycleDateTime"`
}

// SetSubscriptions turns the subscription lookup for name on or off, saves
// the state, and returns AccountSubscriptions.
func (s *Service) SetSubscriptions(ctx context.Context, name string, enabled bool) (SubscriptionsResponse, error) {
	s.mu.Lock()
	acc, ok := s.byName[name]
	changed := ok && acc.subscriptions != enabled
	if changed {
		acc.subscriptions = enabled
	}
	s.mu.Unlock()
	if !ok {
		return SubscriptionsResponse{}, ErrNotFound
	}
	if changed {
		if err := s.persistAccount(acc); err != nil {
			s.logger.Error("persist state after subscriptions switch failed", "account", name, "err", err)
		}
		s.logger.Info("subscriptions lookup switched", "account", name, "enabled", enabled)
	}
	return s.AccountSubscriptions(ctx, name)
}

// AccountSubscriptions reads the tenant's subscriptions from Graph with the
// account's own sign-in, when the lookup is on. A Graph or sign-in failure is
// returned in the response's Error; the only Go error is ErrNotFound.
func (s *Service) AccountSubscriptions(ctx context.Context, name string) (SubscriptionsResponse, error) {
	s.mu.Lock()
	acc, ok := s.byName[name]
	enabled := ok && acc.subscriptions
	var ts *graph.TokenSource
	if ok {
		ts = acc.tokenSource
	}
	s.mu.Unlock()
	if !ok {
		return SubscriptionsResponse{}, ErrNotFound
	}
	if !enabled {
		return SubscriptionsResponse{Subscriptions: []Subscription{}}, nil
	}

	ctx, cancel := context.WithTimeout(ctx, s.requestTimeout)
	defer cancel()
	var page struct {
		Value []graphSubscription `json:"value"`
	}
	res, err := s.client.Get(ctx, ts, "/directory/subscriptions", &page)

	checkedAt := UTC(s.now())
	resp := SubscriptionsResponse{Enabled: true, CheckedAt: &checkedAt, Subscriptions: []Subscription{}}
	switch {
	case res.Outcome != graph.OK:
		resp.Error = subscriptionsError(res)
	case err != nil:
		resp.Error = &QueryError{
			Code:   "decode",
			Reason: "Could not parse subscription data returned by Microsoft Graph",
		}
	default:
		for _, g := range page.Value {
			resp.Subscriptions = append(resp.Subscriptions, Subscription{
				SKU:             g.SKUPartNumber,
				Status:          g.Status,
				IsTrial:         g.IsTrial,
				TotalLicenses:   g.TotalLicenses,
				CreatedAt:       UTCPtr(g.CreatedDateTime),
				NextLifecycleAt: UTCPtr(g.NextLifecycleDateTime),
			})
		}
		// Developer subscriptions (DEVELOPERPACK_E5) first, then by SKU.
		slices.SortStableFunc(resp.Subscriptions, func(a, b Subscription) int {
			da, db := strings.HasPrefix(a.SKU, "DEVELOPERPACK"), strings.HasPrefix(b.SKU, "DEVELOPERPACK")
			if da != db {
				if da {
					return -1
				}
				return 1
			}
			return strings.Compare(a.SKU, b.SKU)
		})
	}
	if resp.Error != nil {
		s.logger.Warn("subscriptions lookup failed", "account", name, "status", res.Status, "code", resp.Error.Code)
	}
	return resp, nil
}

func subscriptionsError(res graph.Result) *QueryError {
	if res.AuthErr != nil {
		return &QueryError{Code: res.AuthErr.Code, Reason: res.AuthErr.Reason}
	}
	code := res.Code
	if code == "" {
		code = res.Outcome.String()
	}
	var (
		reason string
		params map[string]any
	)
	switch {
	case res.Status == http.StatusForbidden:
		reason = "Microsoft Graph denied reading subscriptions (HTTP 403): the app needs Organization.Read.All or Directory.Read.All with admin consent. If still denied after consent, assign the Directory Readers role to the refresh account."
		params = map[string]any{"status": res.Status, "outcome": "rejected"}
	case res.Outcome == graph.Rejected:
		reason = fmt.Sprintf("Microsoft Graph rejected the request (HTTP %d)", res.Status)
		params = map[string]any{"status": res.Status, "outcome": "rejected"}
	case code == "token":
		reason = "Failed to acquire access token. Please try again later."
	case res.Status == 0:
		reason = "Cannot reach Microsoft Graph. Please try again later."
	default:
		reason = fmt.Sprintf("Microsoft Graph is temporarily unavailable (HTTP %d). Please try again later.", res.Status)
		params = map[string]any{"status": res.Status, "outcome": "transient"}
	}
	return &QueryError{Code: code, Reason: reason, Params: params}
}
