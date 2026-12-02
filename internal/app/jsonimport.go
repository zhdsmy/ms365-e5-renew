package app

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

// JSON files that held the data before the database, and the schema versions
// they were written with. They are imported once from the database's
// directory and then renamed to "<name>.imported".
const (
	accountsFileName    = "accounts.json"
	accountsFileVersion = 1
	stateFileName       = "state.json"
	stateFileVersion    = 1
	notifyFileName      = "notify.json"

	importedSuffix = ".imported"
)

// stateFile is the format of state.json.
type stateFile struct {
	Version  int                     `json:"version"`
	Accounts map[string]*accountJSON `json:"accounts"`
}

// accountJSON is one account's entry in state.json.
type accountJSON struct {
	LastRoundID    int                 `json:"last_round_id"`
	NextRunAt      *UTCTime            `json:"next_run_at"`
	Pause          *Pause              `json:"pause"`
	AutoPauseCount int                 `json:"auto_pause_count"`
	Days           map[string]Counters `json:"days"`
	Rounds         []Round             `json:"rounds"`
	Subscriptions  bool                `json:"subscriptions,omitempty"`
}

// accountsFile is the format of accounts.json.
type accountsFile struct {
	Version  int             `json:"version"`
	Accounts []storedAccount `json:"accounts"`
}

// importJSON imports accounts.json, state.json and notify.json from dir into
// an empty database in one transaction and renames them. It does nothing when
// the database already holds data or none of the files exist. On failure the
// database and the files are left as they were.
func (st *store) importJSON(dir string, box *secretBox, logger *slog.Logger, now time.Time) error {
	empty, err := st.isEmpty()
	if err != nil {
		return err
	}
	if !empty {
		return nil
	}
	var present []string
	for _, name := range []string{accountsFileName, stateFileName, notifyFileName} {
		if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
			present = append(present, name)
		} else if !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("stat %s: %w", name, err)
		}
	}
	if len(present) == 0 {
		return nil
	}

	fail := func(err error) error {
		return fmt.Errorf("import %v from %s: %w (nothing was imported and the files are unchanged)", present, dir, err)
	}
	accounts, err := readAccountsFile(filepath.Join(dir, accountsFileName), box)
	if err != nil {
		return fail(err)
	}
	state, err := readStateFile(filepath.Join(dir, stateFileName))
	if err != nil {
		return fail(err)
	}
	notifySet, err := readNotifyFile(filepath.Join(dir, notifyFileName))
	if err != nil {
		return fail(err)
	}

	known := map[string]bool{}
	err = st.tx(func(tx *sql.Tx) error {
		for _, a := range accounts {
			known[a.Name] = true
			s := state.Accounts[a.Name]
			if s == nil {
				s = &accountJSON{}
			}
			if err := insertAccountTx(tx, a, accountState{
				LastRoundID:    s.LastRoundID,
				NextRunAt:      timePtr(s.NextRunAt),
				Pause:          s.Pause,
				AutoPauseCount: s.AutoPauseCount,
				Subscriptions:  s.Subscriptions,
			}); err != nil {
				return fmt.Errorf("account %q: %w", a.Name, err)
			}
			for _, r := range s.Rounds {
				// Per-request rows of older files named Graph paths; keep only the counters.
				r.Results = []Result{}
				if err := insertRoundTx(tx, a.Name, r); err != nil {
					return fmt.Errorf("account %q round %d: %w", a.Name, r.ID, err)
				}
			}
			for day, c := range s.Days {
				if err := saveDayTx(tx, a.Name, day, c); err != nil {
					return fmt.Errorf("account %q day %s: %w", a.Name, day, err)
				}
			}
		}
		if notifySet != nil {
			for name := range notifySet.Accounts {
				if !known[name] {
					delete(notifySet.Accounts, name)
				}
			}
			if err := saveNotifyTx(tx, *notifySet); err != nil {
				return err
			}
		}
		return putSettingTx(tx, settingImported, importedValue{At: UTC(now), Files: present})
	})
	if err != nil {
		return fail(err)
	}

	for _, name := range present {
		from := filepath.Join(dir, name)
		if err := os.Rename(from, from+importedSuffix); err != nil {
			logger.Warn("imported JSON file could not be renamed; it is not read again", "file", name, "err", err)
		}
	}
	for name := range state.Accounts {
		if !known[name] {
			logger.Warn("state.json has an account that accounts.json does not; its state was not imported", "account", name)
		}
	}
	logger.Info("imported JSON data into the database", "files", present, "accounts", len(accounts))
	return nil
}

// readAccountsFile reads accounts.json and checks that every secret opens
// with the current encryption key. A missing file means no accounts.
func readAccountsFile(path string, box *secretBox) ([]storedAccount, error) {
	var f accountsFile
	found, err := readJSONFile(path, &f)
	if err != nil || !found {
		return nil, err
	}
	if f.Version != accountsFileVersion {
		return nil, fmt.Errorf("%s: unsupported schema version %d (want %d)", accountsFileName, f.Version, accountsFileVersion)
	}
	seen := map[string]bool{}
	for _, sa := range f.Accounts {
		if !nameRule.MatchString(sa.Name) || seen[sa.Name] {
			return nil, fmt.Errorf("%s: invalid or duplicate account name %q", accountsFileName, sa.Name)
		}
		seen[sa.Name] = true
		if _, err := box.open(sa.Name, sa.Secret); err != nil {
			return nil, fmt.Errorf("%s: cannot decrypt account %q: encryption_key is not the key the accounts were saved with", accountsFileName, sa.Name)
		}
	}
	return f.Accounts, nil
}

// readStateFile reads state.json. A missing file means no state.
func readStateFile(path string) (*stateFile, error) {
	var sf stateFile
	found, err := readJSONFile(path, &sf)
	if err != nil {
		return nil, err
	}
	if !found {
		return &stateFile{Accounts: map[string]*accountJSON{}}, nil
	}
	if sf.Version != stateFileVersion {
		return nil, fmt.Errorf("%s: unsupported schema version %d (want %d)", stateFileName, sf.Version, stateFileVersion)
	}
	for _, acc := range sf.Accounts {
		if acc == nil {
			continue
		}
		for _, r := range acc.Rounds {
			acc.LastRoundID = max(acc.LastRoundID, r.ID)
		}
	}
	return &sf, nil
}

// readNotifyFile reads notify.json. A missing file returns nil.
func readNotifyFile(path string) (*notify.Settings, error) {
	var set notify.Settings
	found, err := readJSONFile(path, &set)
	if err != nil || !found {
		return nil, err
	}
	if err := set.Validate(); err != nil {
		return nil, fmt.Errorf("%s: %w", notifyFileName, err)
	}
	set.Locale = notify.NormalizeLocale(set.Locale)
	set = set.Clone()
	return &set, nil
}

// readJSONFile decodes path into v and reports whether the file exists.
func readJSONFile(path string, v any) (bool, error) {
	raw, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := json.Unmarshal(raw, v); err != nil {
		return false, fmt.Errorf("decode %s: %w", filepath.Base(path), err)
	}
	return true, nil
}

func timePtr(t *UTCTime) *time.Time {
	if t == nil {
		return nil
	}
	v := t.UTC()
	return &v
}
