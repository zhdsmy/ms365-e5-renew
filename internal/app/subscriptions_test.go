package app_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/app"
)

func TestAccountSubscriptions(t *testing.T) {
	authSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600})
	}))
	defer authSrv.Close()

	var (
		deny       atomic.Bool
		graphCalls atomic.Int32
	)
	graphSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		graphCalls.Add(1)
		if r.Method != http.MethodGet || r.URL.Path != "/v1.0/directory/subscriptions" {
			t.Errorf("unexpected request %s %s", r.Method, r.URL.Path)
		}
		if deny.Load() {
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"error":{"code":"Authorization_RequestDenied","message":"Insufficient privileges"}}`))
			return
		}
		_, _ = w.Write([]byte(`{"value":[
			{"id":"a","skuPartNumber":"FLOW_FREE","status":"Enabled","isTrial":false,"totalLicenses":10000,
			 "createdDateTime":"2024-05-01T00:00:00Z","nextLifecycleDateTime":null},
			{"id":"b","skuPartNumber":"DEVELOPERPACK_E5","status":"Enabled","isTrial":true,"totalLicenses":25,
			 "createdDateTime":"2024-04-30T08:12:34.567Z","nextLifecycleDateTime":"2027-01-30T00:00:00Z"}
		]}`))
	}))
	defer graphSrv.Close()

	clk := newFakeClock(time.Date(2026, 12, 1, 2, 0, 0, 0, time.UTC))
	cfg := makeTestConfig(t, "UTC")
	newService := func() *app.Service {
		svc, err := app.New(cfg, app.Options{
			Version:    "test",
			Logger:     discardLogger(),
			HTTPClient: graphSrv.Client(),
			GraphRoot:  graphSrv.URL,
			Authority:  authSrv.URL,
			Now:        clk.Now,
		})
		if err != nil {
			t.Fatalf("app.New: %v", err)
		}
		return svc
	}

	// Off by default: no Graph call.
	svc := newService()
	got, err := svc.AccountSubscriptions(context.Background(), "main")
	if err != nil {
		t.Fatalf("AccountSubscriptions (off): %v", err)
	}
	if got.Enabled || got.CheckedAt != nil || got.Error != nil || got.Subscriptions == nil || len(got.Subscriptions) != 0 {
		t.Fatalf("off = %+v", got)
	}
	if graphCalls.Load() != 0 {
		t.Fatalf("graph called %d times while off", graphCalls.Load())
	}

	// Turning it on is saved and survives a restart.
	if _, err := svc.SetSubscriptions(context.Background(), "main", true); err != nil {
		t.Fatalf("SetSubscriptions: %v", err)
	}
	_ = svc.Shutdown()
	svc = newService()
	defer svc.Shutdown()

	got, err = svc.AccountSubscriptions(context.Background(), "main")
	if err != nil {
		t.Fatalf("AccountSubscriptions: %v", err)
	}
	if !got.Enabled || got.Error != nil || len(got.Subscriptions) != 2 {
		t.Fatalf("got %+v", got)
	}
	if got.CheckedAt == nil || !got.CheckedAt.Equal(clk.Now()) {
		t.Errorf("checked_at = %v", got.CheckedAt)
	}
	e5 := got.Subscriptions[0]
	if e5.SKU != "DEVELOPERPACK_E5" || e5.Status != "Enabled" || !e5.IsTrial || e5.TotalLicenses != 25 {
		t.Errorf("first subscription = %+v, want DEVELOPERPACK_E5 first", e5)
	}
	if e5.NextLifecycleAt == nil || !e5.NextLifecycleAt.Equal(time.Date(2027, 1, 30, 0, 0, 0, 0, time.UTC)) {
		t.Errorf("next_lifecycle_at = %v", e5.NextLifecycleAt)
	}
	if e5.CreatedAt == nil || e5.CreatedAt.Nanosecond() != 0 {
		t.Errorf("created_at = %v, want whole seconds", e5.CreatedAt)
	}
	if free := got.Subscriptions[1]; free.SKU != "FLOW_FREE" || free.NextLifecycleAt != nil {
		t.Errorf("second subscription = %+v", free)
	}

	deny.Store(true)
	got, err = svc.AccountSubscriptions(context.Background(), "main")
	if err != nil {
		t.Fatalf("AccountSubscriptions (denied): %v", err)
	}
	if got.Error == nil || got.Error.Code != "Authorization_RequestDenied" || !strings.Contains(got.Error.Reason, "403") {
		t.Fatalf("denied error = %+v", got.Error)
	}
	if got.Subscriptions == nil || len(got.Subscriptions) != 0 {
		t.Fatalf("denied subscriptions = %#v, want empty non-nil", got.Subscriptions)
	}

	if _, err := svc.AccountSubscriptions(context.Background(), "nope"); !errors.Is(err, app.ErrNotFound) {
		t.Fatalf("unknown account error = %v, want ErrNotFound", err)
	}
	if _, err := svc.SetSubscriptions(context.Background(), "nope", true); !errors.Is(err, app.ErrNotFound) {
		t.Fatalf("SetSubscriptions unknown account error = %v, want ErrNotFound", err)
	}

	before := graphCalls.Load()
	got, err = svc.SetSubscriptions(context.Background(), "main", false)
	if err != nil || got.Enabled || graphCalls.Load() != before {
		t.Fatalf("switch off = %+v, %v; graph calls %d -> %d", got, err, before, graphCalls.Load())
	}
}
