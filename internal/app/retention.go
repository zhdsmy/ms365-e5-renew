package app

import (
	"fmt"
	"time"
)

// dayLayout formats the day keys of daily counters.
const dayLayout = "2006-01-02"

// Retention is how much history the service keeps: the newest Rounds rounds
// per account, and daily counters for today plus the Days-1 previous days.
type Retention struct {
	Rounds int `json:"rounds"`
	Days   int `json:"days"`
}

// Retention defaults and bounds. The web UI reads them from the API.
var (
	DefaultRetention = Retention{Rounds: 50, Days: 3}
	MinRetention     = Retention{Rounds: 10, Days: 3}
	MaxRetention     = Retention{Rounds: 500, Days: 365}
)

// RetentionResponse is the payload of GET and PUT /api/retention.
type RetentionResponse struct {
	Retention
	Defaults Retention `json:"defaults"`
	Min      Retention `json:"min"`
	Max      Retention `json:"max"`
}

// RetentionUpdate is the body of PUT /api/retention. A missing or null field
// keeps the stored value.
type RetentionUpdate struct {
	Rounds *int `json:"rounds"`
	Days   *int `json:"days"`
}

func (r Retention) validate() error {
	if r.Rounds < MinRetention.Rounds || r.Rounds > MaxRetention.Rounds {
		return &InputError{
			Code:    "invalid_retention_rounds",
			Message: fmt.Sprintf("Rounds kept per account must be between %d and %d", MinRetention.Rounds, MaxRetention.Rounds),
			Params:  map[string]any{"min": MinRetention.Rounds, "max": MaxRetention.Rounds},
		}
	}
	if r.Days < MinRetention.Days || r.Days > MaxRetention.Days {
		return &InputError{
			Code:    "invalid_retention_days",
			Message: fmt.Sprintf("Days of daily counters must be between %d and %d", MinRetention.Days, MaxRetention.Days),
			Params:  map[string]any{"min": MinRetention.Days, "max": MaxRetention.Days},
		}
	}
	return nil
}

// firstKeptDay is the oldest day key (YYYY-MM-DD in loc) that days keeps at now.
func firstKeptDay(now time.Time, loc *time.Location, days int) string {
	return now.In(loc).AddDate(0, 0, -(days - 1)).Format(dayLayout)
}

// RetentionSettings returns the payload of GET /api/retention.
func (s *Service) RetentionSettings() RetentionResponse {
	s.mu.Lock()
	defer s.mu.Unlock()
	return retentionResponse(s.retention)
}

// UpdateRetention validates and saves u. Lowering a value drops the rounds
// and daily counters it no longer keeps, in the database and in memory.
func (s *Service) UpdateRetention(u RetentionUpdate) (RetentionResponse, error) {
	if u.Rounds == nil && u.Days == nil {
		return RetentionResponse{}, &InputError{Code: "no_changes", Message: "No fields to update"}
	}

	s.saveMu.Lock()
	defer s.saveMu.Unlock()

	s.mu.Lock()
	next := s.retention
	s.mu.Unlock()
	if u.Rounds != nil {
		next.Rounds = *u.Rounds
	}
	if u.Days != nil {
		next.Days = *u.Days
	}
	if err := next.validate(); err != nil {
		return RetentionResponse{}, err
	}
	now := s.now()
	if err := s.store.saveRetention(next, firstKeptDay(now, s.loc, next.Days)); err != nil {
		return RetentionResponse{}, fmt.Errorf("save retention: %w", err)
	}

	s.mu.Lock()
	s.retention = next
	for _, acc := range s.accounts {
		if len(acc.rounds) > next.Rounds {
			acc.rounds = acc.rounds[:next.Rounds]
		}
		s.pruneDaysLocked(acc, now)
	}
	s.mu.Unlock()
	s.logger.Info("retention changed", "rounds", next.Rounds, "days", next.Days)
	return retentionResponse(next), nil
}

func retentionResponse(r Retention) RetentionResponse {
	return RetentionResponse{Retention: r, Defaults: DefaultRetention, Min: MinRetention, Max: MaxRetention}
}
