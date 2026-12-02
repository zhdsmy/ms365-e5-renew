package app

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"math/rand/v2"
	"net/http"
	"net/url"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/config"
	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

const (
	defaultRequestTimeout  = 30 * time.Second
	defaultRoundTimeout    = 5 * time.Minute
	defaultShutdownTimeout = 30 * time.Second
	defaultTickInterval    = 1 * time.Second
	defaultMaxRetries      = 3
	defaultMaxRetryWait    = 10 * time.Second
	maxAutoResumeBackoff   = 7 * 24 * time.Hour

	initialDelayMin = 10 * time.Second
	initialDelayMax = 60 * time.Second
)

// Options configures optional dependencies and timers for Service.
type Options struct {
	Version         string
	Commit          string // short git commit; "" when unknown
	Logger          *slog.Logger
	HTTPClient      *http.Client
	NotifyClient    *http.Client
	GraphRoot       string
	Authority       string
	Now             func() time.Time
	Rand            *rand.Rand
	RequestTimeout  time.Duration
	RoundTimeout    time.Duration
	ShutdownTimeout time.Duration
	TickInterval    time.Duration
	MaxRetries      int
	MaxRetryWait    time.Duration
}

type accountRuntime struct {
	// Settings (protected by Service.mu; replaced only by UpdateAccount).
	// A round reads the copies taken when it starts.
	cfg         accountConfig
	maskedUser  string
	tokenSource *graph.TokenSource

	// Persisted fields (protected by Service.mu).
	lastRoundID    int
	nextRunAt      *time.Time
	pause          *Pause
	autoPauseCount int
	days           map[string]Counters
	rounds         []Round // newest first, capped at retention.Rounds
	subscriptions  bool    // the E5 subscription lookup is on

	// Ephemeral runtime fields (protected by Service.mu).
	running               bool
	probing               bool
	probePrevPause        *Pause
	probePrevN            int
	roundCancel           context.CancelFunc
	roundCanceled         *atomic.Bool
	manualActionDuringRun string // "", "pause", "resume"
}

// Service manages all accounts, scheduling, renewal rounds, and persistence.
// The in-memory model answers every read; the database only receives writes.
type Service struct {
	cfg             *config.Config
	loc             *time.Location
	version         string
	commit          string
	startedAt       UTCTime
	logger          *slog.Logger
	client          *graph.Client
	httpClient      *http.Client
	authority       string
	notifyClient    *http.Client
	store           *store
	box             *secretBox
	transit         *transitKey
	nowFn           func() time.Time
	requestTimeout  time.Duration
	roundTimeout    time.Duration
	shutdownTimeout time.Duration
	tickInterval    time.Duration

	randMu sync.Mutex
	rng    *rand.Rand

	// Lock order: manageMu -> notifyMu -> saveMu -> mu (never reverse; any
	// of them may be skipped).
	manageMu sync.Mutex // serializes AddAccount, UpdateAccount and DeleteAccount
	saveMu   sync.Mutex // orders database writes of account state, rounds and retention
	mu       sync.Mutex

	notifyMu    sync.Mutex // guards notifySet and notifySaved
	notifySet   notify.Settings
	notifySaved bool // notifySet was saved in the web UI

	retention Retention // protected by mu
	accounts  []*accountRuntime
	byName    map[string]*accountRuntime
	stopping  bool

	drainCtx    context.Context
	drainCancel context.CancelFunc
	wakeCh      chan struct{}
	wg          sync.WaitGroup
}

// New builds a Service from cfg, loading persisted state if present.
func New(cfg *config.Config, opts Options) (*Service, error) {
	if cfg == nil {
		return nil, errors.New("nil config")
	}
	logger := opts.Logger
	if logger == nil {
		logger = slog.Default()
	}
	nowFn := opts.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	rng := opts.Rand
	if rng == nil {
		rng = rand.New(rand.NewPCG(rand.Uint64(), rand.Uint64()))
	}
	httpClient := opts.HTTPClient
	if httpClient == nil {
		httpClient = defaultHTTPClient(cfg.Concurrency)
	}
	notifyClient := opts.NotifyClient
	if notifyClient == nil {
		notifyClient = httpClient
	}

	reqTimeout := opts.RequestTimeout
	if reqTimeout <= 0 {
		reqTimeout = defaultRequestTimeout
	}
	roundTimeout := opts.RoundTimeout
	if roundTimeout <= 0 {
		roundTimeout = defaultRoundTimeout
	}
	shutdownTimeout := opts.ShutdownTimeout
	if shutdownTimeout <= 0 {
		shutdownTimeout = defaultShutdownTimeout
	}
	tickInterval := opts.TickInterval
	if tickInterval <= 0 {
		tickInterval = defaultTickInterval
	}
	maxRetries := opts.MaxRetries
	if maxRetries <= 0 {
		maxRetries = defaultMaxRetries
	}
	maxRetryWait := opts.MaxRetryWait
	if maxRetryWait <= 0 {
		maxRetryWait = defaultMaxRetryWait
	}
	version := opts.Version
	if version == "" {
		version = "dev"
	}

	box, err := newSecretBox(cfg.EncryptionKey)
	if err != nil {
		return nil, err
	}
	transit, err := newTransitKey()
	if err != nil {
		return nil, err
	}
	st, err := openStore(cfg.Database)
	if err != nil {
		return nil, err
	}
	data, accountCfgs, err := loadData(st, cfg.Database, box, logger, nowFn().UTC())
	if err != nil {
		_ = st.close()
		return nil, err
	}
	notifySet, notifySaved := defaultNotifySettings(cfg.Notify), false
	if data.Notify != nil {
		notifySet, notifySaved = *data.Notify, true
	}

	now := nowFn().UTC()
	drainCtx, drainCancel := context.WithCancel(context.Background())

	s := &Service{
		cfg:             cfg,
		loc:             cfg.Location(),
		version:         version,
		commit:          opts.Commit,
		startedAt:       UTC(now),
		logger:          logger,
		client:          &graph.Client{HTTP: httpClient, Root: opts.GraphRoot, MaxRetries: maxRetries, MaxRetryWait: maxRetryWait},
		httpClient:      httpClient,
		authority:       opts.Authority,
		notifyClient:    notifyClient,
		store:           st,
		box:             box,
		transit:         transit,
		notifySet:       notifySet,
		notifySaved:     notifySaved,
		retention:       data.Retention,
		nowFn:           nowFn,
		requestTimeout:  reqTimeout,
		roundTimeout:    roundTimeout,
		shutdownTimeout: shutdownTimeout,
		tickInterval:    tickInterval,
		rng:             rng,
		byName:          make(map[string]*accountRuntime, len(data.Accounts)),
		drainCtx:        drainCtx,
		drainCancel:     drainCancel,
		wakeCh:          make(chan struct{}, 1),
	}

	// Build account runtimes in saved order.
	var needsStagger []*accountRuntime
	for i, a := range data.Accounts {
		accCfg := accountCfgs[i]
		rt := s.newRuntime(accCfg, s.newTokenSource(accCfg))
		rt.lastRoundID = a.State.LastRoundID
		rt.autoPauseCount = a.State.AutoPauseCount
		rt.subscriptions = a.State.Subscriptions
		if a.State.Pause != nil {
			rt.pause = a.State.Pause.clone()
			// Repair invariant: manual pause never has auto_resume_at.
			if rt.pause.Code == PauseCodeManual {
				rt.pause.AutoResumeAt = nil
			} else if rt.autoPauseCount < 1 {
				rt.autoPauseCount = 1
			}
		} else if a.State.NextRunAt != nil && a.State.NextRunAt.After(now) {
			t := a.State.NextRunAt.UTC()
			rt.nextRunAt = &t
		}
		maps.Copy(rt.days, a.Days)
		rt.rounds = a.Rounds
		if len(rt.rounds) > 0 {
			rt.lastRoundID = max(rt.lastRoundID, rt.rounds[0].ID)
		}

		if rt.pause == nil && rt.nextRunAt == nil {
			needsStagger = append(needsStagger, rt)
		}

		s.accounts = append(s.accounts, rt)
		s.byName[accCfg.Name] = rt
	}

	// Stagger initial starts across [10s, 60s) for active accounts without a future next_run_at.
	if n := len(needsStagger); n > 0 {
		span := initialDelayMax - initialDelayMin
		slot := span / time.Duration(n)
		for i, rt := range needsStagger {
			var delay time.Duration
			if slot <= 0 {
				delay = initialDelayMin + s.randDuration(span)
			} else {
				base := initialDelayMin + time.Duration(i)*slot
				delay = base + s.randDuration(slot)
			}
			t := now.Add(delay).UTC().Truncate(time.Second)
			rt.nextRunAt = &t
		}
	}

	// Save the start times now: this also checks that the database is writable.
	if err := s.persistAllStates(); err != nil {
		drainCancel()
		_ = st.close()
		return nil, fmt.Errorf("database %s is not writable: %w", cfg.Database, err)
	}
	logger.Info("accounts loaded", "count", len(s.accounts))

	return s, nil
}

// loadData imports the JSON files of earlier releases into a new database at
// dbPath, then reads the database and decrypts the account secrets.
func loadData(st *store, dbPath string, box *secretBox, logger *slog.Logger, now time.Time) (*storedData, []accountConfig, error) {
	if err := st.importJSON(filepath.Dir(dbPath), box, logger, now); err != nil {
		return nil, nil, err
	}
	data, err := st.load()
	if err != nil {
		return nil, nil, fmt.Errorf("read database %s: %w", dbPath, err)
	}
	if data.Notify != nil {
		if err := data.Notify.Validate(); err != nil {
			return nil, nil, fmt.Errorf("database %s: notification settings: %w", dbPath, err)
		}
	}
	cfgs := make([]accountConfig, len(data.Accounts))
	for i, a := range data.Accounts {
		secret, err := box.open(a.Account.Name, a.Account.Secret)
		if err != nil {
			return nil, nil, fmt.Errorf("cannot decrypt account %q in %s: encryption_key is not the key the accounts were saved with. "+
				"Restore that key, or move the database away and add the accounts again in the web UI", a.Account.Name, dbPath)
		}
		cfgs[i] = accountConfig{
			Name: a.Account.Name, Auth: a.Account.Auth, Username: a.Account.Username,
			ClientID: a.Account.ClientID, Tenant: a.Account.Tenant, Secret: secret,
		}
	}
	return data, cfgs, nil
}

func defaultHTTPClient(concurrency int) *http.Client {
	tr := http.DefaultTransport.(*http.Transport).Clone()
	tr.MaxIdleConnsPerHost = max(concurrency, 8)
	tr.IdleConnTimeout = 90 * time.Second
	return &http.Client{Transport: tr}
}

func (s *Service) now() time.Time {
	return s.nowFn().UTC()
}

func (s *Service) randIntN(n int) int {
	if n <= 1 {
		return 0
	}
	s.randMu.Lock()
	v := s.rng.IntN(n)
	s.randMu.Unlock()
	return v
}

func (s *Service) randDuration(d time.Duration) time.Duration {
	if d <= 0 {
		return 0
	}
	s.randMu.Lock()
	v := time.Duration(s.rng.Int64N(int64(d)))
	s.randMu.Unlock()
	return v
}

func (s *Service) randShuffle(n int, swap func(i, j int)) {
	s.randMu.Lock()
	s.rng.Shuffle(n, swap)
	s.randMu.Unlock()
}

func (s *Service) nextInterval() time.Duration {
	span := s.cfg.IntervalMax - s.cfg.IntervalMin
	return s.cfg.IntervalMin + s.randDuration(span)
}

func (s *Service) wake() {
	select {
	case s.wakeCh <- struct{}{}:
	default:
	}
}

// Run starts the background scheduler loop and blocks until ctx is canceled.
// On cancellation it stops scheduling new rounds, waits up to ShutdownTimeout
// for running rounds to finish, and saves the account state.
func (s *Service) Run(ctx context.Context) error {
	ticker := time.NewTicker(s.tickInterval)
	defer ticker.Stop()

	s.Step()
loop:
	for {
		select {
		case <-ctx.Done():
			break loop
		case <-ticker.C:
			s.Step()
		case <-s.wakeCh:
			s.Step()
		}
	}

	return s.Shutdown()
}

// Shutdown stops scheduling, waits up to ShutdownTimeout for running rounds,
// cancels any stragglers, and saves the account state. It does not close the
// database: the web server may still be answering requests. Call Close after
// the web server has stopped.
func (s *Service) Shutdown() error {
	s.mu.Lock()
	s.stopping = true
	s.mu.Unlock()

	done := make(chan struct{})
	go func() {
		s.wg.Wait()
		close(done)
	}()

	timer := time.NewTimer(s.shutdownTimeout)
	defer timer.Stop()

	select {
	case <-done:
		s.drainCancel()
	case <-timer.C:
		s.logger.Warn("shutdown grace period elapsed, canceling running rounds", "timeout", s.shutdownTimeout)
		s.drainCancel()
		<-done
	}

	if err := s.persistAllStates(); err != nil {
		s.logger.Error("failed to save state during shutdown", "err", err)
		return err
	}
	return nil
}

// Close closes the database. The Service must not be used afterwards.
func (s *Service) Close() error {
	return s.store.close()
}

// Step checks all accounts once against the current clock and launches any due
// normal rounds or auto-resume probe rounds. Exported for deterministic tests.
func (s *Service) Step() int {
	now := s.now()
	launched := 0

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.stopping {
		return 0
	}

	for _, acc := range s.accounts {
		if acc.running {
			continue
		}
		if acc.pause != nil {
			if acc.pause.Code != PauseCodeManual && acc.pause.AutoResumeAt != nil && !now.Before(acc.pause.AutoResumeAt.Time) {
				s.launchRoundLocked(acc, true)
				launched++
			}
			continue
		}
		if acc.nextRunAt != nil && !now.Before(*acc.nextRunAt) {
			s.launchRoundLocked(acc, false)
			launched++
		}
	}
	return launched
}

// WaitRounds blocks until all currently running rounds (and their notifications) complete.
func (s *Service) WaitRounds() {
	s.wg.Wait()
}

func (s *Service) launchRoundLocked(acc *accountRuntime, probe bool) {
	roundCtx, cancel := context.WithTimeout(s.drainCtx, s.roundTimeout)
	canceled := &atomic.Bool{}
	var prevPause *Pause
	var prevN int
	if probe && acc.pause != nil {
		prevPause = acc.pause.clone()
		prevN = acc.autoPauseCount
	}
	acc.running = true
	acc.probing = probe
	acc.probePrevPause = prevPause
	acc.probePrevN = prevN
	acc.pause = nil
	acc.nextRunAt = nil
	acc.roundCancel = cancel
	acc.roundCanceled = canceled
	acc.manualActionDuringRun = ""
	cfg, ts := acc.cfg, acc.tokenSource

	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		defer cancel()
		s.executeRound(roundCtx, canceled, acc, cfg, ts, probe, prevPause, prevN)
	}()
}

// executeRound runs one round with the settings cfg and ts that were current
// when it started. It touches acc only while holding s.mu.
func (s *Service) executeRound(roundCtx context.Context, canceled *atomic.Bool, acc *accountRuntime, cfg accountConfig, ts *graph.TokenSource, wasProbing bool, prevPause *Pause, prevN int) {
	startedAt := s.now().Truncate(time.Second)

	// Clear any sticky mid-round refresh error from an earlier round before signing in.
	ts.ResetRefreshError()

	// Step 1: Acquire (or reuse cached) access token before running Graph requests.
	tokCtx, cancelTok := context.WithTimeout(roundCtx, s.requestTimeout)
	_, tokErr := ts.Token(tokCtx)
	cancelTok()

	var (
		results   = []Result{}
		authErr   *graph.AuthError
		tokenInfo *TokenError
	)

	if tokErr != nil {
		var (
			ae *graph.AuthError
			he *graph.TokenHTTPError
		)
		switch {
		case errors.As(tokErr, &ae):
			authErr = ae
			tokenInfo = &TokenError{Code: ae.Code, Reason: ae.Reason}
		case errors.As(tokErr, &he):
			code := "http_error"
			params := map[string]any{"status": he.Status}
			if he.Unavailable() {
				code = "http_unavailable"
			} else if he.OAuthError != "" {
				params["oauth_error"] = he.OAuthError
			}
			tokenInfo = &TokenError{Code: code, Reason: he.Error(), Params: params}
		default:
			tokenInfo = &TokenError{Code: graph.ErrKind(tokErr), Reason: sanitizeErr(tokErr)}
		}
	} else {
		avail := graph.Available(cfg.Auth == graph.AuthClientSecret)
		n := len(avail)
		minK := min(10, n)
		k := minK + s.randIntN(n-minK+1)
		s.randShuffle(n, func(i, j int) { avail[i], avail[j] = avail[j], avail[i] })
		chosen := avail[:k]

		appUser := ""
		if cfg.Auth == graph.AuthClientSecret {
			appUser = cfg.Username
		}

		batchCtx, cancelBatch := context.WithCancel(roundCtx)
		defer cancelBatch()

		rawResults := make([]Result, k)
		executed := make([]bool, k)
		sem := make(chan struct{}, s.cfg.Concurrency)
		var (
			wg        sync.WaitGroup
			authErrMu sync.Mutex
		)
	dispatchLoop:
		for i, ep := range chosen {
			select {
			case <-batchCtx.Done():
				break dispatchLoop
			case sem <- struct{}{}:
			}
			if batchCtx.Err() != nil {
				<-sem
				break dispatchLoop
			}
			executed[i] = true
			wg.Add(1)
			go func(idx int, endpoint graph.Endpoint) {
				defer wg.Done()
				defer func() { <-sem }()

				reqCtx, cancelReq := context.WithTimeout(batchCtx, s.requestTimeout)
				gr := s.client.Call(reqCtx, ts, endpoint, appUser)
				cancelReq()

				rawResults[idx] = Result{
					Endpoint:   endpoint.ID,
					Permission: endpoint.Permission,
					Method:     gr.Method,
					Status:     gr.Status,
					Outcome:    gr.Outcome.String(),
					Code:       gr.Code,
					ElapsedMs:  gr.Elapsed.Milliseconds(),
				}
				if gr.AuthErr != nil {
					authErrMu.Lock()
					if authErr == nil {
						authErr = gr.AuthErr
					}
					authErrMu.Unlock()
					// Stop remaining requests immediately to avoid repeated failed logins / smart lockout.
					cancelBatch()
				}
			}(i, ep)
		}
		wg.Wait()

		results = make([]Result, 0, k)
		for i := range chosen {
			if executed[i] {
				results = append(results, rawResults[i])
			}
		}
	}

	finishedAt := s.now().Truncate(time.Second)
	if finishedAt.Before(startedAt) {
		finishedAt = startedAt
	}

	var okCount, rejectedCount, transientCount int
	for _, r := range results {
		switch r.Outcome {
		case "ok":
			okCount++
		case "rejected":
			rejectedCount++
		default:
			transientCount++
		}
	}

	if authErr != nil && tokenInfo == nil {
		tokenInfo = &TokenError{Code: authErr.Code, Reason: authErr.Reason}
	}

	var (
		notifyEv   *notify.Event
		roundID    int
		finalState string
		nextRunLog string
	)

	s.mu.Lock()
	manualAction := acc.manualActionDuringRun
	acc.running = false
	acc.probing = false
	acc.probePrevPause = nil
	acc.probePrevN = 0
	acc.roundCancel = nil
	acc.roundCanceled = nil
	acc.manualActionDuringRun = ""

	if canceled.Load() || s.drainCtx.Err() != nil {
		// Canceled rounds (manual pause or shutdown drainCancel) must never be scored
		// as completed or failed rounds, must not advance auto_pause_count, and must
		// not emit resume_failed.
		switch {
		case acc.pause != nil:
			// Preserve manual pause.
		case wasProbing && manualAction != "resume":
			// Restore prior automatic pause metadata untouched when shutdown cancels a probe.
			acc.pause = prevPause
			acc.autoPauseCount = prevN
			acc.nextRunAt = nil
		case !s.stopping:
			// Operator paused then resumed while the canceled round unwound: schedule next run within 10 s.
			delay := time.Second + s.randDuration(4*time.Second)
			nr := s.now().Add(delay).Truncate(time.Second)
			acc.nextRunAt = &nr
		}
		stopping := s.stopping
		s.mu.Unlock()
		if !stopping {
			if err := s.persistAccount(acc); err != nil {
				s.logger.Error("persist state failed", "account", cfg.Name, "err", err)
			}
			s.wake()
		}
		return
	}

	acc.lastRoundID++
	roundID = acc.lastRoundID
	round := Round{
		RoundSummary: RoundSummary{
			ID:         roundID,
			StartedAt:  UTC(startedAt),
			FinishedAt: UTC(finishedAt),
			Requests:   len(results),
			OK:         okCount,
			Rejected:   rejectedCount,
			Transient:  transientCount,
			TokenError: tokenInfo,
		},
		Results: results,
	}

	acc.rounds = append([]Round{round}, acc.rounds...)
	if len(acc.rounds) > s.retention.Rounds {
		acc.rounds = acc.rounds[:s.retention.Rounds]
	}

	dayKey := finishedAt.In(s.loc).Format("2006-01-02")
	dayCnt := acc.days[dayKey]
	dayCnt.Rounds++
	dayCnt.Requests += round.Requests
	dayCnt.OK += round.OK
	dayCnt.Rejected += round.Rejected
	dayCnt.Transient += round.Transient
	acc.days[dayKey] = dayCnt
	s.pruneDaysLocked(acc, finishedAt)

	if wasProbing && manualAction != "resume" {
		switch {
		case authErr != nil:
			nextN := prevN + 1
			acc.autoPauseCount = nextN
			acc.pause = s.makeAutoPause(authErr.Code, authErr.Reason, nil, finishedAt, nextN)
			acc.nextRunAt = nil
			notifyEv = &notify.Event{
				Event:      notify.EventResumeFailed,
				Account:    cfg.Name,
				ReasonCode: authErr.Code,
				Reason:     authErr.Reason,
				Time:       finishedAt,
			}
		case round.OK == 0 && round.Rejected >= 3:
			nextN := prevN + 1
			reason := allRejectedReason(round.Rejected)
			params := map[string]any{"rejected": round.Rejected}
			acc.autoPauseCount = nextN
			acc.pause = s.makeAutoPause(PauseCodeAllRejected, reason, params, finishedAt, nextN)
			acc.nextRunAt = nil
			notifyEv = &notify.Event{
				Event:      notify.EventResumeFailed,
				Account:    cfg.Name,
				ReasonCode: PauseCodeAllRejected,
				Params:     params,
				Reason:     reason,
				Time:       finishedAt,
			}
		case round.OK >= 1:
			acc.pause = nil
			acc.autoPauseCount = 0
			nr := finishedAt.Add(s.nextInterval())
			acc.nextRunAt = &nr
			notifyEv = &notify.Event{
				Event:      notify.EventResumed,
				Account:    cfg.Name,
				ReasonCode: "probe_ok",
				Reason:     "Auto-resume probe succeeded",
				Time:       finishedAt,
			}
		default:
			// Passed pause rules (e.g. transient failures only) but had 0 OK:
			// auto-resume requires at least 1 OK to reactivate.
			nextN := prevN + 1
			code := PauseCodeProbeNoOK
			reason := "Auto-resume probe received no successful responses"
			var params map[string]any
			if prevPause != nil {
				code = prevPause.Code
				reason = prevPause.Reason
				params = maps.Clone(prevPause.Params)
			}
			acc.autoPauseCount = nextN
			acc.pause = s.makeAutoPause(code, reason, params, finishedAt, nextN)
			acc.nextRunAt = nil
			notifyEv = &notify.Event{
				Event:      notify.EventResumeFailed,
				Account:    cfg.Name,
				ReasonCode: code,
				Params:     params,
				Reason:     reason,
				Time:       finishedAt,
			}
		}
	} else {
		switch {
		case authErr != nil:
			acc.autoPauseCount = 1
			acc.pause = s.makeAutoPause(authErr.Code, authErr.Reason, nil, finishedAt, 1)
			acc.nextRunAt = nil
			notifyEv = &notify.Event{
				Event:      notify.EventPaused,
				Account:    cfg.Name,
				ReasonCode: authErr.Code,
				Reason:     authErr.Reason,
				Time:       finishedAt,
			}
		case round.OK == 0 && round.Rejected >= 3:
			reason := allRejectedReason(round.Rejected)
			params := map[string]any{"rejected": round.Rejected}
			acc.autoPauseCount = 1
			acc.pause = s.makeAutoPause(PauseCodeAllRejected, reason, params, finishedAt, 1)
			acc.nextRunAt = nil
			notifyEv = &notify.Event{
				Event:      notify.EventPaused,
				Account:    cfg.Name,
				ReasonCode: PauseCodeAllRejected,
				Params:     params,
				Reason:     reason,
				Time:       finishedAt,
			}
		default:
			acc.pause = nil
			acc.autoPauseCount = 0
			nr := finishedAt.Add(s.nextInterval())
			acc.nextRunAt = &nr
		}
	}

	if acc.pause != nil {
		finalState = StatePaused
	} else {
		finalState = StateIdle
		if acc.nextRunAt != nil {
			nextRunLog = acc.nextRunAt.Format(time.RFC3339)
		}
	}
	s.mu.Unlock()

	if err := s.persistRound(acc, round, dayKey, finishedAt); err != nil {
		s.logger.Error("persist round failed", "account", cfg.Name, "round_id", roundID, "err", err)
	}

	s.logger.Info("round finished",
		"account", cfg.Name,
		"round_id", roundID,
		"probe", wasProbing,
		"requests", round.Requests,
		"ok", round.OK,
		"rejected", round.Rejected,
		"transient", round.Transient,
		"state", finalState,
		"next_run_at", nextRunLog,
	)

	if notifyEv != nil {
		s.sendNotify(s.drainCtx, *notifyEv)
	}
}

func (s *Service) makeAutoPause(code, reason string, params map[string]any, since time.Time, n int) *Pause {
	delay := AutoResumeDelay(s.cfg.ResumeAfter, n)
	resumeAt := UTC(since.Add(delay))
	return &Pause{
		Code:         code,
		Reason:       reason,
		Params:       maps.Clone(params),
		Since:        UTC(since),
		AutoResumeAt: &resumeAt,
	}
}

// AutoResumeDelay computes base * 2^(n-1), capped at 7 days.
func AutoResumeDelay(base time.Duration, n int) time.Duration {
	if n < 1 {
		n = 1
	}
	d := base
	for i := 1; i < n; i++ {
		if d >= maxAutoResumeBackoff/2 {
			return maxAutoResumeBackoff
		}
		d *= 2
	}
	if d > maxAutoResumeBackoff {
		return maxAutoResumeBackoff
	}
	return d
}

func allRejectedReason(rejected int) string {
	return fmt.Sprintf("All requests rejected in this round (0 succeeded, %d rejected)", rejected)
}

func (s *Service) pruneDaysLocked(acc *accountRuntime, now time.Time) {
	keepFrom := firstKeptDay(now, s.loc, s.retention.Days)
	for k := range acc.days {
		if k < keepFrom {
			delete(acc.days, k)
		}
	}
}

// stateLocked returns the state of acc to save. It needs mu.
func stateLocked(acc *accountRuntime) accountState {
	// Keep the previous pause while an auto-resume probe is in flight, so a
	// crash mid-probe never loses pause timers or backoff count.
	pause := acc.pause.clone()
	autoPauseCount := acc.autoPauseCount
	if acc.running && acc.probing && acc.probePrevPause != nil && acc.manualActionDuringRun == "" {
		pause = acc.probePrevPause.clone()
		autoPauseCount = acc.probePrevN
	}
	var nextRunAt *time.Time
	if acc.nextRunAt != nil {
		t := *acc.nextRunAt
		nextRunAt = &t
	}
	return accountState{
		LastRoundID:    acc.lastRoundID,
		NextRunAt:      nextRunAt,
		Pause:          pause,
		AutoPauseCount: autoPauseCount,
		Subscriptions:  acc.subscriptions,
	}
}

// persistAccount saves the state of acc unless acc was deleted.
func (s *Service) persistAccount(acc *accountRuntime) error {
	s.saveMu.Lock()
	defer s.saveMu.Unlock()
	s.mu.Lock()
	if s.byName[acc.cfg.Name] != acc {
		s.mu.Unlock()
		return nil
	}
	ns := namedState{Name: acc.cfg.Name, State: stateLocked(acc)}
	s.mu.Unlock()
	return s.store.saveStates([]namedState{ns})
}

// persistAllStates saves the state of every account in one transaction.
func (s *Service) persistAllStates() error {
	s.saveMu.Lock()
	defer s.saveMu.Unlock()
	s.mu.Lock()
	states := make([]namedState, len(s.accounts))
	for i, acc := range s.accounts {
		states[i] = namedState{Name: acc.cfg.Name, State: stateLocked(acc)}
	}
	s.mu.Unlock()
	return s.store.saveStates(states)
}

// persistRound saves a finished round of acc with its day counters and the
// account state, and drops what the retention setting no longer keeps.
func (s *Service) persistRound(acc *accountRuntime, r Round, dayKey string, finishedAt time.Time) error {
	s.saveMu.Lock()
	defer s.saveMu.Unlock()
	s.mu.Lock()
	if s.byName[acc.cfg.Name] != acc {
		s.mu.Unlock()
		return nil
	}
	name := acc.cfg.Name
	state := stateLocked(acc)
	day := acc.days[dayKey]
	keep := s.retention
	s.mu.Unlock()
	return s.store.saveRound(name, r, dayKey, day, state, keep.Rounds, firstKeptDay(finishedAt, s.loc, keep.Days))
}

// Health returns the payload for GET /api/health.
func (s *Service) Health() HealthResponse {
	return HealthResponse{
		OK:           true,
		Version:      s.version,
		Commit:       s.commit,
		AuthRequired: s.cfg.AdminToken != "",
	}
}

// Overview returns the payload for GET /api/overview.
func (s *Service) Overview() OverviewResponse {
	now := s.now()
	todayKey := now.In(s.loc).Format("2006-01-02")
	yesterdayKey := now.In(s.loc).AddDate(0, 0, -1).Format("2006-01-02")

	s.mu.Lock()
	defer s.mu.Unlock()

	var todayTotal, yesterdayTotal Counters
	accounts := make([]AccountSummary, 0, len(s.accounts))
	for _, acc := range s.accounts {
		todayTotal.add(acc.days[todayKey])
		yesterdayTotal.add(acc.days[yesterdayKey])
		accounts = append(accounts, s.accountSummaryLocked(acc, todayKey))
	}

	return OverviewResponse{
		Version:   s.version,
		Commit:    s.commit,
		StartedAt: s.startedAt,
		Now:       UTC(now),
		Timezone:  s.cfg.Timezone,
		Today:     todayTotal,
		Yesterday: yesterdayTotal,
		Accounts:  accounts,
	}
}

// AccountDetail returns the payload for GET /api/accounts/{name}.
func (s *Service) AccountDetail(name string) (AccountDetailResponse, error) {
	now := s.now()
	todayKey := now.In(s.loc).Format("2006-01-02")

	s.mu.Lock()
	defer s.mu.Unlock()

	acc, ok := s.byName[name]
	if !ok {
		return AccountDetailResponse{}, ErrNotFound
	}

	var lastRound *Round
	if len(acc.rounds) > 0 {
		lr := acc.rounds[0].clone()
		lastRound = &lr
	}

	recent := make([]RoundSummary, len(acc.rounds))
	for i, r := range acc.rounds {
		recent[i] = r.RoundSummary.clone()
	}

	stats := aggregateEndpointStats(acc.rounds)

	return AccountDetailResponse{
		Account:       s.accountSummaryLocked(acc, todayKey),
		LastRound:     lastRound,
		RecentRounds:  recent,
		EndpointStats: stats,
	}, nil
}

// PauseAccount manually pauses name with reason (or empty string when omitted).
// Pausing an already paused account preserves its existing pause.
func (s *Service) PauseAccount(name, reason string) (AccountSummary, error) {
	now := s.now()
	todayKey := now.In(s.loc).Format("2006-01-02")
	reason = strings.TrimSpace(reason)

	s.mu.Lock()
	acc, ok := s.byName[name]
	if !ok {
		s.mu.Unlock()
		return AccountSummary{}, ErrNotFound
	}
	changed := false
	if acc.pause == nil {
		acc.pause = &Pause{
			Code:         PauseCodeManual,
			Reason:       reason,
			Since:        UTC(now),
			AutoResumeAt: nil,
		}
		acc.nextRunAt = nil
		acc.autoPauseCount = 0
		if acc.running {
			acc.manualActionDuringRun = "pause"
			if acc.roundCanceled != nil {
				acc.roundCanceled.Store(true)
			}
			if acc.roundCancel != nil {
				acc.roundCancel()
			}
		}
		changed = true
	}
	summary := s.accountSummaryLocked(acc, todayKey)
	s.mu.Unlock()

	if changed {
		if err := s.persistAccount(acc); err != nil {
			s.logger.Error("persist state after pause failed", "account", name, "err", err)
		}
		s.logger.Info("account paused manually", "account", name)
	}
	return summary, nil
}

// ResumeAccount resumes name into idle state with next_run_at within 10 s.
func (s *Service) ResumeAccount(name string) (AccountSummary, error) {
	now := s.now()
	todayKey := now.In(s.loc).Format("2006-01-02")

	s.mu.Lock()
	acc, ok := s.byName[name]
	if !ok {
		s.mu.Unlock()
		return AccountSummary{}, ErrNotFound
	}

	acc.pause = nil
	acc.autoPauseCount = 0
	if acc.running {
		acc.manualActionDuringRun = "resume"
		acc.probing = false
		acc.probePrevPause = nil
		acc.probePrevN = 0
	} else {
		// Schedule within 10 s (between 1s and 5s, strictly <= 10s).
		delay := time.Second + s.randDuration(4*time.Second)
		nr := now.Add(delay).UTC().Truncate(time.Second)
		acc.nextRunAt = &nr
	}
	summary := s.accountSummaryLocked(acc, todayKey)
	s.mu.Unlock()

	if err := s.persistAccount(acc); err != nil {
		s.logger.Error("persist state after resume failed", "account", name, "err", err)
	}
	s.wake()
	s.logger.Info("account resumed manually", "account", name)
	return summary, nil
}

// TriggerRun starts a renewal round for name immediately.
// Returns ErrNotFound, ErrBusy (while running), or ErrPaused (while paused).
func (s *Service) TriggerRun(name string) (AccountSummary, error) {
	now := s.now()
	todayKey := now.In(s.loc).Format("2006-01-02")

	s.mu.Lock()
	acc, ok := s.byName[name]
	if !ok {
		s.mu.Unlock()
		return AccountSummary{}, ErrNotFound
	}
	if acc.pause != nil {
		s.mu.Unlock()
		return AccountSummary{}, ErrPaused
	}
	if acc.running || s.stopping {
		s.mu.Unlock()
		return AccountSummary{}, ErrBusy
	}
	s.launchRoundLocked(acc, false)
	summary := s.accountSummaryLocked(acc, todayKey)
	s.mu.Unlock()

	if err := s.persistAccount(acc); err != nil {
		s.logger.Error("persist state after manual run failed", "account", name, "err", err)
	}
	s.logger.Info("account round triggered manually", "account", name)
	return summary, nil
}

// Endpoints describes the compiled endpoint catalog.
func (s *Service) Endpoints() EndpointsResponse {
	return AllEndpoints()
}

// AllEndpoints describes the compiled endpoint catalog: its source, the
// endpoint count and the permissions per sign-in mode, without paths.
func AllEndpoints() EndpointsResponse {
	return EndpointsResponse{
		Source: graph.CatalogSource,
		Counts: EndpointCounts{
			Password:     len(graph.Available(false)),
			ClientSecret: len(graph.Available(true)),
		},
		Permissions: EndpointPermissions{
			Password:     graph.Permissions(false),
			ClientSecret: graph.Permissions(true),
		},
	}
}

func (s *Service) accountSummaryLocked(acc *accountRuntime, todayKey string) AccountSummary {
	state := StateIdle
	var nextRun *UTCTime
	var pauseCopy *Pause

	switch {
	case acc.pause != nil:
		state = StatePaused
		pauseCopy = acc.pause.clone()
	case acc.running:
		state = StateRunning
	default:
		state = StateIdle
		nextRun = UTCPtr(acc.nextRunAt)
	}

	var lastRound *RoundSummary
	if len(acc.rounds) > 0 {
		lr := acc.rounds[0].RoundSummary.clone()
		lastRound = &lr
	}

	return AccountSummary{
		Name:      acc.cfg.Name,
		Username:  acc.maskedUser,
		Auth:      string(acc.cfg.Auth),
		State:     state,
		NextRunAt: nextRun,
		LastRound: lastRound,
		Pause:     pauseCopy,
		Today:     acc.days[todayKey],
	}
}

func aggregateEndpointStats(rounds []Round) []EndpointStat {
	type agg struct {
		stat    EndpointStat
		totalMs int64
	}
	byID := make(map[int]*agg)
	// rounds is newest-first, so the first time we see an endpoint gives its latest status/time.
	for _, r := range rounds {
		for _, res := range r.Results {
			a, ok := byID[res.Endpoint]
			if !ok {
				lastAt := r.StartedAt
				a = &agg{
					stat: EndpointStat{
						Endpoint:   res.Endpoint,
						Permission: res.Permission,
						Method:     res.Method,
						LastStatus: res.Status,
						LastCode:   res.Code,
						LastAt:     &lastAt,
					},
				}
				byID[res.Endpoint] = a
			}
			a.stat.Calls++
			switch res.Outcome {
			case "ok":
				a.stat.OK++
			case "rejected":
				a.stat.Rejected++
			default:
				a.stat.Transient++
			}
			a.totalMs += res.ElapsedMs
		}
	}

	out := make([]EndpointStat, 0, len(byID))
	for _, a := range byID {
		if a.stat.Calls > 0 {
			a.stat.AvgMs = a.totalMs / int64(a.stat.Calls)
		}
		out = append(out, a.stat)
	}
	slices.SortFunc(out, func(a, b EndpointStat) int {
		return cmp.Compare(a.Endpoint, b.Endpoint)
	})
	return out
}

func sanitizeErr(err error) string {
	var ue *url.Error
	if errors.As(err, &ue) {
		return fmt.Sprintf("%s: %v", ue.Op, ue.Err)
	}
	return err.Error()
}
