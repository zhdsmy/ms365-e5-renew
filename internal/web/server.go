// Package web serves the HTTP API defined in docs/api.md and the embedded frontend.
package web

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"path"
	"strings"

	"github.com/zhdsmy/ms365-e5-renew/internal/app"
	webembed "github.com/zhdsmy/ms365-e5-renew/web"
)

const (
	// CSPHeader is the Content-Security-Policy header required by docs/api.md.
	CSPHeader = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'"

	// MaxBodyBytes is the 4 KiB request body limit specified in docs/api.md.
	MaxBodyBytes = 4096

	assetsCacheControl = "public, max-age=31536000, immutable"
)

// Backend is the subset of app.Service used by the HTTP handler.
type Backend interface {
	Health() app.HealthResponse
	Overview() app.OverviewResponse
	AccountDetail(name string) (app.AccountDetailResponse, error)
	TransitKey() app.TransitKeyResponse
	AddAccount(ctx context.Context, in app.AccountInput) (app.AccountSummary, error)
	UpdateAccount(ctx context.Context, name string, u app.AccountUpdate) (app.AccountSummary, error)
	DeleteAccount(name string) error
	AccountSubscriptions(ctx context.Context, name string) (app.SubscriptionsResponse, error)
	SetSubscriptions(ctx context.Context, name string, enabled bool) (app.SubscriptionsResponse, error)
	PauseAccount(name, reason string) (app.AccountSummary, error)
	ResumeAccount(name string) (app.AccountSummary, error)
	TriggerRun(name string) (app.AccountSummary, error)
	Endpoints() app.EndpointsResponse
	NotifySettings() app.NotifySettingsResponse
	UpdateGlobalNotify(u app.GlobalNotifyUpdate) (app.NotifySettingsResponse, error)
	UpdateAccountNotify(name string, u app.AccountNotifyUpdate) (app.NotifySettingsResponse, error)
	TestNotify(ctx context.Context, req app.NotifyTestRequest) (app.NotifyTestResponse, error)
	RetentionSettings() app.RetentionResponse
	UpdateRetention(u app.RetentionUpdate) (app.RetentionResponse, error)
}

// Options configures the HTTP handler.
type Options struct {
	AdminToken string
	DistFS     fs.FS // defaults to sub-FS "dist" of web.Dist
	Logger     *slog.Logger
}

// Handler serves both /api/* and the embedded SPA frontend.
type Handler struct {
	backend    Backend
	adminToken string
	tokenHash  [32]byte
	distFS     fs.FS
	logger     *slog.Logger
}

// NewHandler constructs a Handler wired to backend.
func NewHandler(backend Backend, opts Options) (*Handler, error) {
	distFS := opts.DistFS
	if distFS == nil {
		sub, err := fs.Sub(webembed.Dist, "dist")
		if err != nil {
			return nil, err
		}
		distFS = sub
	}
	logger := opts.Logger
	if logger == nil {
		logger = slog.Default()
	}
	h := &Handler{
		backend:    backend,
		adminToken: opts.AdminToken,
		distFS:     distFS,
		logger:     logger,
	}
	if opts.AdminToken != "" {
		h.tokenHash = sha256.Sum256([]byte(opts.AdminToken))
	}
	return h, nil
}

// ServeHTTP dispatches /api/* routes and frontend static/SPA requests with
// security headers applied to every response.
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Security-Policy", CSPHeader)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "no-referrer")

	if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
		h.serveAPI(w, r)
		return
	}
	h.serveFrontend(w, r)
}

func (h *Handler) serveAPI(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")

	if r.URL.Path == "/api/health" {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			writeMethodNotAllowed(w, "GET, HEAD")
			return
		}
		writeJSON(w, http.StatusOK, h.backend.Health())
		return
	}

	if !h.authorized(r) {
		code := "unauthorized"
		msg := "Admin token required"
		if r.Header.Get("Authorization") != "" {
			code = "invalid_token"
			msg = "Incorrect admin token"
		}
		w.Header().Set("WWW-Authenticate", "Bearer")
		writeError(w, http.StatusUnauthorized, code, msg, nil)
		return
	}

	switch {
	case r.URL.Path == "/api/overview":
		if r.Method != http.MethodGet {
			writeMethodNotAllowed(w, "GET")
			return
		}
		writeJSON(w, http.StatusOK, h.backend.Overview())
		return

	case r.URL.Path == "/api/endpoints":
		if r.Method != http.MethodGet {
			writeMethodNotAllowed(w, "GET")
			return
		}
		writeJSON(w, http.StatusOK, h.backend.Endpoints())
		return

	case r.URL.Path == "/api/transit-key":
		if r.Method != http.MethodGet {
			writeMethodNotAllowed(w, "GET")
			return
		}
		writeJSON(w, http.StatusOK, h.backend.TransitKey())
		return

	case r.URL.Path == "/api/accounts":
		h.handleAddAccount(w, r)
		return

	case r.URL.Path == "/api/notify":
		h.handleNotify(w, r)
		return

	case r.URL.Path == "/api/notify/test":
		h.handleNotifyTest(w, r)
		return

	case r.URL.Path == "/api/retention":
		h.handleRetention(w, r)
		return

	case strings.HasPrefix(r.URL.Path, "/api/accounts/"):
		rest := strings.TrimPrefix(r.URL.Path, "/api/accounts/")
		parts := strings.Split(rest, "/")
		if len(parts) == 1 && parts[0] != "" {
			h.handleAccount(w, r, parts[0])
			return
		}
		if len(parts) == 2 && parts[0] != "" {
			name, action := parts[0], parts[1]
			switch action {
			case "pause":
				h.handlePause(w, r, name)
				return
			case "resume":
				h.handleResume(w, r, name)
				return
			case "run":
				h.handleRun(w, r, name)
				return
			case "notify":
				h.handleAccountNotify(w, r, name)
				return
			case "subscriptions":
				h.handleSubscriptions(w, r, name)
				return
			}
		}
	}

	writeError(w, http.StatusNotFound, "not_found", "API route not found", nil)
}

func (h *Handler) handleAddAccount(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, "POST")
		return
	}
	var body app.AccountInput
	if !decodeBody(w, r, &body) {
		return
	}
	summary, err := h.backend.AddAccount(r.Context(), body)
	if err != nil {
		h.writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, summary)
}

func (h *Handler) handleAccount(w http.ResponseWriter, r *http.Request, name string) {
	switch r.Method {
	case http.MethodGet:
		detail, err := h.backend.AccountDetail(name)
		if err != nil {
			h.writeDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, detail)
	case http.MethodPut:
		var body app.AccountUpdate
		if !decodeBody(w, r, &body) {
			return
		}
		summary, err := h.backend.UpdateAccount(r.Context(), name, body)
		if err != nil {
			h.writeDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, summary)
	case http.MethodDelete:
		if _, ok := readLimitedBody(w, r); !ok {
			return
		}
		if err := h.backend.DeleteAccount(name); err != nil {
			h.writeDomainError(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		writeMethodNotAllowed(w, "GET, PUT, DELETE")
	}
}

func (h *Handler) handlePause(w http.ResponseWriter, r *http.Request, name string) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, "POST")
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if !decodeBody(w, r, &body) {
		return
	}
	summary, err := h.backend.PauseAccount(name, body.Reason)
	if err != nil {
		h.writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, summary)
}

func (h *Handler) handleResume(w http.ResponseWriter, r *http.Request, name string) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, "POST")
		return
	}
	if _, ok := readLimitedBody(w, r); !ok {
		return
	}
	summary, err := h.backend.ResumeAccount(name)
	if err != nil {
		h.writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, summary)
}

func (h *Handler) handleRun(w http.ResponseWriter, r *http.Request, name string) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, "POST")
		return
	}
	if _, ok := readLimitedBody(w, r); !ok {
		return
	}
	summary, err := h.backend.TriggerRun(name)
	if err != nil {
		h.writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusAccepted, summary)
}

func (h *Handler) handleSubscriptions(w http.ResponseWriter, r *http.Request, name string) {
	var (
		subs app.SubscriptionsResponse
		err  error
	)
	switch r.Method {
	case http.MethodGet:
		subs, err = h.backend.AccountSubscriptions(r.Context(), name)
	case http.MethodPut:
		var body struct {
			Enabled *bool `json:"enabled"`
		}
		if !decodeBody(w, r, &body) {
			return
		}
		if body.Enabled == nil {
			writeError(w, http.StatusBadRequest, "invalid_enabled", `"enabled" must be true or false`, nil)
			return
		}
		subs, err = h.backend.SetSubscriptions(r.Context(), name, *body.Enabled)
	default:
		writeMethodNotAllowed(w, "GET, PUT")
		return
	}
	if err != nil {
		h.writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, subs)
}

func (h *Handler) handleNotify(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, h.backend.NotifySettings())
	case http.MethodPut:
		var body app.GlobalNotifyUpdate
		if !decodeBody(w, r, &body) {
			return
		}
		resp, err := h.backend.UpdateGlobalNotify(body)
		if err != nil {
			h.writeDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, resp)
	default:
		writeMethodNotAllowed(w, "GET, PUT")
	}
}

func (h *Handler) handleRetention(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		writeJSON(w, http.StatusOK, h.backend.RetentionSettings())
	case http.MethodPut:
		var body app.RetentionUpdate
		if !decodeBody(w, r, &body) {
			return
		}
		resp, err := h.backend.UpdateRetention(body)
		if err != nil {
			h.writeDomainError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, resp)
	default:
		writeMethodNotAllowed(w, "GET, PUT")
	}
}

func (h *Handler) handleAccountNotify(w http.ResponseWriter, r *http.Request, name string) {
	if r.Method != http.MethodPut {
		writeMethodNotAllowed(w, "PUT")
		return
	}
	var body app.AccountNotifyUpdate
	if !decodeBody(w, r, &body) {
		return
	}
	resp, err := h.backend.UpdateAccountNotify(name, body)
	if err != nil {
		h.writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *Handler) handleNotifyTest(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeMethodNotAllowed(w, "POST")
		return
	}
	var body app.NotifyTestRequest
	if !decodeBody(w, r, &body) {
		return
	}
	resp, err := h.backend.TestNotify(r.Context(), body)
	if err != nil {
		h.writeDomainError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

// decodeBody strictly decodes an optional JSON body into dst. An empty body
// leaves dst unchanged. It writes a 400 error and returns false on failure.
func decodeBody(w http.ResponseWriter, r *http.Request, dst any) bool {
	raw, ok := readLimitedBody(w, r)
	if !ok {
		return false
	}
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return true
	}
	dec := json.NewDecoder(bytes.NewReader(trimmed))
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Invalid JSON request body", nil)
		return false
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		writeError(w, http.StatusBadRequest, "trailing_json", "Request body contains trailing data", nil)
		return false
	}
	return true
}

func readLimitedBody(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
	if r.ContentLength > MaxBodyBytes {
		writeError(w, http.StatusBadRequest, "body_too_large", "Request body exceeds the 4 KiB limit", map[string]any{"limit": MaxBodyBytes})
		return nil, false
	}
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	raw, err := io.ReadAll(r.Body)
	if err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			writeError(w, http.StatusBadRequest, "body_too_large", "Request body exceeds the 4 KiB limit", map[string]any{"limit": MaxBodyBytes})
			return nil, false
		}
		writeError(w, http.StatusBadRequest, "body_read_failed", "Failed to read request body", nil)
		return nil, false
	}
	return raw, true
}

func (h *Handler) authorized(r *http.Request) bool {
	if h.adminToken == "" {
		return true
	}
	scheme, token, ok := strings.Cut(r.Header.Get("Authorization"), " ")
	if !ok || !strings.EqualFold(scheme, "Bearer") || token == "" {
		return false
	}
	gotHash := sha256.Sum256([]byte(token))
	return subtle.ConstantTimeCompare(gotHash[:], h.tokenHash[:]) == 1
}

func (h *Handler) writeDomainError(w http.ResponseWriter, err error) {
	var (
		inputErr  *app.InputError
		signInErr *app.SignInError
	)
	switch {
	case errors.As(err, &inputErr):
		code := inputErr.Code
		if code == "" {
			code = "bad_request"
		}
		writeError(w, http.StatusBadRequest, code, inputErr.Message, inputErr.Params)
	case errors.As(err, &signInErr):
		status := http.StatusBadGateway
		if signInErr.Rejected {
			status = http.StatusUnprocessableEntity
		}
		writeError(w, status, "sign_in_failed", signInErr.Error(), signInErr.Params)
	case errors.Is(err, app.ErrTransitKeyChanged):
		writeError(w, http.StatusConflict, "transit_key_changed", "The service restarted and its encryption key changed. Please try again.", nil)
	case errors.Is(err, app.ErrNotFound):
		writeError(w, http.StatusNotFound, "account_not_found", "Account not found", nil)
	case errors.Is(err, app.ErrBusy):
		writeError(w, http.StatusConflict, "busy", "Account is already running", nil)
	case errors.Is(err, app.ErrPaused):
		writeError(w, http.StatusConflict, "paused", "Account is paused", nil)
	default:
		h.logger.Error("unexpected API error", "err", err)
		writeError(w, http.StatusInternalServerError, "internal", "Internal server error", nil)
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	data, err := json.Marshal(v)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal", "Failed to encode response", nil)
		return
	}
	data = append(data, '\n')
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}

func writeMethodNotAllowed(w http.ResponseWriter, allow string) {
	w.Header().Set("Allow", allow)
	writeError(w, http.StatusMethodNotAllowed, "method_not_allowed", "HTTP method not allowed", nil)
}

func writeError(w http.ResponseWriter, status int, code, message string, params map[string]any) {
	data, _ := json.Marshal(app.ErrorResponse{Error: code, Message: message, Params: params})
	data = append(data, '\n')
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}

func (h *Handler) serveFrontend(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusMethodNotAllowed)
		_, _ = w.Write([]byte("method not allowed\n"))
		return
	}

	clean := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if clean == "" || clean == "index.html" || clean == ".gitkeep" || strings.HasSuffix(clean, "/.gitkeep") {
		h.serveIndex(w, r)
		return
	}

	if h.tryServeFile(w, r, clean) {
		return
	}
	h.serveIndex(w, r)
}

func (h *Handler) tryServeFile(w http.ResponseWriter, r *http.Request, name string) bool {
	f, err := h.distFS.Open(name)
	if err != nil {
		return false
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil || info.IsDir() {
		return false
	}

	if strings.HasPrefix(name, "assets/") {
		w.Header().Set("Cache-Control", assetsCacheControl)
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	// Go's MIME table has no entry for the web app manifest; ServeContent
	// keeps a type that is already set.
	if path.Ext(name) == ".webmanifest" {
		w.Header().Set("Content-Type", "application/manifest+json")
	}

	rs, ok := f.(io.ReadSeeker)
	if !ok {
		data, err := io.ReadAll(f)
		if err != nil {
			return false
		}
		rs = bytes.NewReader(data)
	}
	http.ServeContent(w, r, info.Name(), info.ModTime(), rs)
	return true
}

func (h *Handler) serveIndex(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-cache")
	f, err := h.distFS.Open("index.html")
	if err != nil {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		if r.Method != http.MethodHead {
			_, _ = w.Write([]byte("frontend not built\n"))
		}
		return
	}
	defer f.Close()

	info, err := f.Stat()
	if err != nil || info.IsDir() {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		if r.Method != http.MethodHead {
			_, _ = w.Write([]byte("frontend not built\n"))
		}
		return
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	rs, ok := f.(io.ReadSeeker)
	if !ok {
		data, err := io.ReadAll(f)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		rs = bytes.NewReader(data)
	}
	http.ServeContent(w, r, "index.html", info.ModTime(), rs)
}
