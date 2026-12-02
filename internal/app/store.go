package app

import (
	"database/sql"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"

	_ "modernc.org/sqlite" // registers the "sqlite" database/sql driver (pure Go)

	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

//go:embed migrations/*.sql
var migrationFS embed.FS

// Keys of the settings table.
const (
	settingNotify    = "notify"
	settingRetention = "retention"
	settingImported  = "imported_json"
)

// dbBusyTimeoutMs is how long a statement waits for a lock held by another
// connection, such as a running backup.
const dbBusyTimeoutMs = 5000

// store is the SQLite persistence layer. All SQL of the service lives here.
type store struct {
	db *sql.DB
}

// accountState is the scheduler state of one account that survives restarts.
type accountState struct {
	LastRoundID    int
	NextRunAt      *time.Time
	Pause          *Pause
	AutoPauseCount int
	Subscriptions  bool
}

// namedState is the state of the account Name.
type namedState struct {
	Name  string
	State accountState
}

// storedData is everything openStore's caller needs to rebuild the service.
type storedData struct {
	Accounts  []storedAccountData // in saved order
	Notify    *notify.Settings    // nil until saved in the web UI
	Retention Retention
}

// storedAccountData is one account with its state and history.
type storedAccountData struct {
	Account storedAccount
	State   accountState
	Days    map[string]Counters
	Rounds  []Round // newest first
}

// notifySettingValue is the JSON stored under settingNotify.
type notifySettingValue struct {
	Locale string        `json:"locale"`
	Global notify.Target `json:"global"`
}

// importedValue is the JSON stored under settingImported.
type importedValue struct {
	At    UTCTime  `json:"at"`
	Files []string `json:"files"`
}

// openStore opens (creating if needed) the database at path with mode 0600
// and applies pending migrations.
func openStore(path string) (*store, error) {
	if strings.ContainsRune(path, '?') {
		return nil, fmt.Errorf("database path %q must not contain '?'", path)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, fmt.Errorf("create database directory: %w", err)
	}
	// SQLite gives the -wal and -shm files the database file's mode.
	f, err := os.OpenFile(path, os.O_RDWR|os.O_CREATE, 0o600)
	if err != nil {
		return nil, fmt.Errorf("open database %s: %w", path, err)
	}
	_ = f.Close()
	if err := os.Chmod(path, 0o600); err != nil {
		return nil, fmt.Errorf("chmod database %s: %w", path, err)
	}
	db, err := openDB(path, "_pragma=journal_mode(WAL)&_pragma=synchronous(FULL)&_txlock=immediate")
	if err != nil {
		return nil, fmt.Errorf("open database %s: %w", path, err)
	}
	st := &store{db: db}
	if err := st.migrate(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("database %s: %w", path, err)
	}
	return st, nil
}

// openDB opens path with foreign keys on, a busy timeout, temporary data in
// memory (the container's root file system is read-only), one connection, and
// the extra DSN parameters.
func openDB(path, params string) (*sql.DB, error) {
	dsn := fmt.Sprintf("%s?_pragma=busy_timeout(%d)&_pragma=foreign_keys(1)&_pragma=temp_store(2)", path, dbBusyTimeoutMs)
	if params != "" {
		dsn += "&" + params
	}
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if err := db.Ping(); err != nil {
		_ = db.Close()
		return nil, err
	}
	return db, nil
}

func (st *store) close() error {
	return st.db.Close()
}

// migrate applies the embedded migrations newer than PRAGMA user_version.
func (st *store) migrate() error {
	names, err := fs.Glob(migrationFS, "migrations/*.sql")
	if err != nil {
		return err
	}
	slices.Sort(names)
	var version int
	if err := st.db.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		return fmt.Errorf("read schema version: %w", err)
	}
	if version > len(names) {
		return fmt.Errorf("schema version %d is newer than this release supports (%d); run a newer release", version, len(names))
	}
	for i := version; i < len(names); i++ {
		body, err := migrationFS.ReadFile(names[i])
		if err != nil {
			return err
		}
		err = st.tx(func(tx *sql.Tx) error {
			if _, err := tx.Exec(string(body)); err != nil {
				return err
			}
			_, err := tx.Exec(fmt.Sprintf("PRAGMA user_version = %d", i+1))
			return err
		})
		if err != nil {
			return fmt.Errorf("migration %s: %w", path.Base(names[i]), err)
		}
	}
	if version > 0 && version < len(names) {
		// Rebuild the file so rows a migration removed or rewrote are not
		// left in free pages or the WAL.
		if _, err := st.db.Exec("VACUUM"); err != nil {
			return fmt.Errorf("vacuum after migration: %w", err)
		}
		if _, err := st.db.Exec("PRAGMA wal_checkpoint(TRUNCATE)"); err != nil {
			return fmt.Errorf("checkpoint after migration: %w", err)
		}
	}
	return nil
}

func (st *store) tx(fn func(*sql.Tx) error) error {
	tx, err := st.db.Begin()
	if err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}

// isEmpty reports whether the database holds no accounts and no settings.
func (st *store) isEmpty() (bool, error) {
	var n int
	err := st.db.QueryRow("SELECT (SELECT COUNT(*) FROM accounts) + (SELECT COUNT(*) FROM settings)").Scan(&n)
	return n == 0, err
}

// load reads all accounts with their state, the newest rounds (up to the
// retention setting), day counters, and settings.
func (st *store) load() (*storedData, error) {
	out := &storedData{Retention: DefaultRetention}
	if err := st.loadSettings(out); err != nil {
		return nil, err
	}

	rows, err := st.db.Query(`SELECT name, auth, username, client_id, tenant, secret,
		last_round_id, next_run_at, pause, auto_pause_count, subscriptions
		FROM accounts ORDER BY position`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var (
			a         storedAccountData
			auth      string
			nextRunAt sql.NullString
			pause     sql.NullString
		)
		if err := rows.Scan(&a.Account.Name, &auth, &a.Account.Username, &a.Account.ClientID,
			&a.Account.Tenant, &a.Account.Secret, &a.State.LastRoundID, &nextRunAt, &pause,
			&a.State.AutoPauseCount, &a.State.Subscriptions); err != nil {
			return nil, err
		}
		a.Account.Auth = graph.AuthMode(auth)
		if nextRunAt.Valid {
			t, err := time.Parse(time.RFC3339, nextRunAt.String)
			if err != nil {
				return nil, fmt.Errorf("account %q next_run_at: %w", a.Account.Name, err)
			}
			a.State.NextRunAt = &t
		}
		if pause.Valid {
			a.State.Pause = &Pause{}
			if err := json.Unmarshal([]byte(pause.String), a.State.Pause); err != nil {
				return nil, fmt.Errorf("account %q pause: %w", a.Account.Name, err)
			}
		}
		a.Days = map[string]Counters{}
		a.Rounds = []Round{}
		out.Accounts = append(out.Accounts, a)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()

	for i := range out.Accounts {
		a := &out.Accounts[i]
		if a.Rounds, err = st.loadRounds(a.Account.Name, out.Retention.Rounds); err != nil {
			return nil, err
		}
		if a.Days, err = st.loadDays(a.Account.Name); err != nil {
			return nil, err
		}
	}
	if out.Notify != nil {
		if err := st.loadOverrides(out.Notify); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (st *store) loadSettings(out *storedData) error {
	rows, err := st.db.Query("SELECT key, value FROM settings")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var key, value string
		if err := rows.Scan(&key, &value); err != nil {
			return err
		}
		switch key {
		case settingNotify:
			var v notifySettingValue
			if err := json.Unmarshal([]byte(value), &v); err != nil {
				return fmt.Errorf("setting %s: %w", key, err)
			}
			out.Notify = &notify.Settings{
				Version:  notify.SettingsVersion,
				Locale:   notify.NormalizeLocale(v.Locale),
				Global:   v.Global,
				Accounts: map[string]notify.Override{},
			}
		case settingRetention:
			var r Retention
			if err := json.Unmarshal([]byte(value), &r); err != nil {
				return fmt.Errorf("setting %s: %w", key, err)
			}
			if err := r.validate(); err != nil {
				return fmt.Errorf("setting %s: %w", key, err)
			}
			out.Retention = r
		}
	}
	return rows.Err()
}

func (st *store) loadRounds(account string, limit int) ([]Round, error) {
	rows, err := st.db.Query(`SELECT id, started_at, finished_at, requests, ok, rejected, transient, token_error, results
		FROM rounds WHERE account = ? ORDER BY id DESC LIMIT ?`, account, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Round{}
	for rows.Next() {
		var (
			r                     Round
			startedAt, finishedAt string
			tokenErr              sql.NullString
			results               string
		)
		if err := rows.Scan(&r.ID, &startedAt, &finishedAt, &r.Requests, &r.OK, &r.Rejected, &r.Transient,
			&tokenErr, &results); err != nil {
			return nil, err
		}
		if err := errors.Join(
			r.StartedAt.UnmarshalJSON([]byte(`"`+startedAt+`"`)),
			r.FinishedAt.UnmarshalJSON([]byte(`"`+finishedAt+`"`)),
			json.Unmarshal([]byte(results), &r.Results),
		); err != nil {
			return nil, fmt.Errorf("account %q round %d: %w", account, r.ID, err)
		}
		if tokenErr.Valid {
			r.TokenError = &TokenError{}
			if err := json.Unmarshal([]byte(tokenErr.String), r.TokenError); err != nil {
				return nil, fmt.Errorf("account %q round %d token_error: %w", account, r.ID, err)
			}
		}
		if r.Results == nil {
			r.Results = []Result{}
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (st *store) loadDays(account string) (map[string]Counters, error) {
	rows, err := st.db.Query(`SELECT day, rounds, requests, ok, rejected, transient
		FROM day_counters WHERE account = ?`, account)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]Counters{}
	for rows.Next() {
		var (
			day string
			c   Counters
		)
		if err := rows.Scan(&day, &c.Rounds, &c.Requests, &c.OK, &c.Rejected, &c.Transient); err != nil {
			return nil, err
		}
		out[day] = c
	}
	return out, rows.Err()
}

func (st *store) loadOverrides(set *notify.Settings) error {
	rows, err := st.db.Query("SELECT account, mode, target FROM notify_overrides")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var (
			name, mode, target string
			o                  notify.Override
		)
		if err := rows.Scan(&name, &mode, &target); err != nil {
			return err
		}
		if err := json.Unmarshal([]byte(target), &o.Target); err != nil {
			return fmt.Errorf("notify override %q: %w", name, err)
		}
		o.Mode = mode
		set.Accounts[name] = o
	}
	return rows.Err()
}

// insertAccount appends an account after the existing ones.
func (st *store) insertAccount(a storedAccount, s accountState) error {
	return st.tx(func(tx *sql.Tx) error { return insertAccountTx(tx, a, s) })
}

func insertAccountTx(tx *sql.Tx, a storedAccount, s accountState) error {
	nextRunAt, pause, err := encodeState(s)
	if err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT INTO accounts (name, position, auth, username, client_id, tenant, secret,
		last_round_id, next_run_at, pause, auto_pause_count, subscriptions)
		VALUES (?, (SELECT COALESCE(MAX(position), 0) + 1 FROM accounts), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		a.Name, string(a.Auth), a.Username, a.ClientID, a.Tenant, a.Secret,
		s.LastRoundID, nextRunAt, pause, s.AutoPauseCount, s.Subscriptions)
	return err
}

// updateAccountSettings replaces an account's sign-in settings.
func (st *store) updateAccountSettings(a storedAccount) error {
	_, err := st.db.Exec(`UPDATE accounts SET username = ?, client_id = ?, tenant = ?, secret = ? WHERE name = ?`,
		a.Username, a.ClientID, a.Tenant, a.Secret, a.Name)
	return err
}

// deleteAccount removes an account; its rounds, day counters and
// notification override go with it (ON DELETE CASCADE).
func (st *store) deleteAccount(name string) error {
	_, err := st.db.Exec("DELETE FROM accounts WHERE name = ?", name)
	return err
}

// saveStates writes the state of the given accounts in one transaction.
func (st *store) saveStates(states []namedState) error {
	if len(states) == 0 {
		return nil
	}
	return st.tx(func(tx *sql.Tx) error {
		for _, ns := range states {
			if err := saveStateTx(tx, ns.Name, ns.State); err != nil {
				return err
			}
		}
		return nil
	})
}

func saveStateTx(tx *sql.Tx, name string, s accountState) error {
	nextRunAt, pause, err := encodeState(s)
	if err != nil {
		return err
	}
	_, err = tx.Exec(`UPDATE accounts SET last_round_id = ?, next_run_at = ?, pause = ?,
		auto_pause_count = ?, subscriptions = ? WHERE name = ?`,
		s.LastRoundID, nextRunAt, pause, s.AutoPauseCount, s.Subscriptions, name)
	return err
}

// saveRound stores a finished round, its day's counters and the account's
// new state in one transaction, then drops rounds and days the retention
// setting no longer keeps.
func (st *store) saveRound(name string, r Round, day string, dayCounters Counters, s accountState, keepRounds int, keepFromDay string) error {
	return st.tx(func(tx *sql.Tx) error {
		if err := insertRoundTx(tx, name, r); err != nil {
			return err
		}
		if err := saveDayTx(tx, name, day, dayCounters); err != nil {
			return err
		}
		if err := saveStateTx(tx, name, s); err != nil {
			return err
		}
		if _, err := tx.Exec(`DELETE FROM rounds WHERE account = ?1 AND id <= (
			SELECT id FROM rounds WHERE account = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)`, name, keepRounds); err != nil {
			return err
		}
		_, err := tx.Exec("DELETE FROM day_counters WHERE account = ? AND day < ?", name, keepFromDay)
		return err
	})
}

func insertRoundTx(tx *sql.Tx, account string, r Round) error {
	results, err := json.Marshal(r.Results)
	if err != nil {
		return err
	}
	var tokenErr *string
	if r.TokenError != nil {
		b, err := json.Marshal(r.TokenError)
		if err != nil {
			return err
		}
		s := string(b)
		tokenErr = &s
	}
	_, err = tx.Exec(`INSERT INTO rounds (account, id, started_at, finished_at, requests, ok, rejected, transient, token_error, results)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		account, r.ID, formatTime(r.StartedAt.Time), formatTime(r.FinishedAt.Time),
		r.Requests, r.OK, r.Rejected, r.Transient, tokenErr, string(results))
	return err
}

func saveDayTx(tx *sql.Tx, account, day string, c Counters) error {
	_, err := tx.Exec(`INSERT INTO day_counters (account, day, rounds, requests, ok, rejected, transient)
		VALUES (?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (account, day) DO UPDATE SET rounds = excluded.rounds, requests = excluded.requests,
		ok = excluded.ok, rejected = excluded.rejected, transient = excluded.transient`,
		account, day, c.Rounds, c.Requests, c.OK, c.Rejected, c.Transient)
	return err
}

// saveNotify replaces the global notification settings and all overrides.
func (st *store) saveNotify(set notify.Settings) error {
	return st.tx(func(tx *sql.Tx) error { return saveNotifyTx(tx, set) })
}

func saveNotifyTx(tx *sql.Tx, set notify.Settings) error {
	if err := putSettingTx(tx, settingNotify, notifySettingValue{Locale: set.Locale, Global: set.Global}); err != nil {
		return err
	}
	if _, err := tx.Exec("DELETE FROM notify_overrides"); err != nil {
		return err
	}
	for _, name := range slices.Sorted(maps.Keys(set.Accounts)) {
		o := set.Accounts[name]
		target, err := json.Marshal(o.Target)
		if err != nil {
			return err
		}
		if _, err := tx.Exec("INSERT INTO notify_overrides (account, mode, target) VALUES (?, ?, ?)",
			name, o.Mode, string(target)); err != nil {
			return fmt.Errorf("notify override %q: %w", name, err)
		}
	}
	return nil
}

// saveRetention stores r and drops what it no longer keeps, for every account.
func (st *store) saveRetention(r Retention, keepFromDay string) error {
	return st.tx(func(tx *sql.Tx) error {
		if err := putSettingTx(tx, settingRetention, r); err != nil {
			return err
		}
		if _, err := tx.Exec(`DELETE FROM rounds WHERE id <= (
			SELECT r2.id FROM rounds AS r2 WHERE r2.account = rounds.account ORDER BY r2.id DESC LIMIT 1 OFFSET ?)`,
			r.Rounds); err != nil {
			return err
		}
		_, err := tx.Exec("DELETE FROM day_counters WHERE day < ?", keepFromDay)
		return err
	})
}

func putSettingTx(tx *sql.Tx, key string, v any) error {
	b, err := json.Marshal(v)
	if err != nil {
		return err
	}
	_, err = tx.Exec(`INSERT INTO settings (key, value) VALUES (?, ?)
		ON CONFLICT (key) DO UPDATE SET value = excluded.value`, key, string(b))
	return err
}

func encodeState(s accountState) (nextRunAt, pause *string, err error) {
	if s.NextRunAt != nil {
		v := formatTime(*s.NextRunAt)
		nextRunAt = &v
	}
	if s.Pause != nil {
		b, err := json.Marshal(s.Pause)
		if err != nil {
			return nil, nil, err
		}
		v := string(b)
		pause = &v
	}
	return nextRunAt, pause, nil
}

func formatTime(t time.Time) string {
	return t.UTC().Format(time.RFC3339)
}

// Backup writes a consistent copy of the database at dbPath to dest (mode
// 0600) while the service may be running. It refuses to overwrite dest.
func Backup(dbPath, dest string) error {
	if _, err := os.Stat(dbPath); err != nil {
		return fmt.Errorf("database %s: %w", dbPath, err)
	}
	// VACUUM INTO accepts an empty file, so create it first to set its mode.
	f, err := os.OpenFile(dest, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		if errors.Is(err, fs.ErrExist) {
			return fmt.Errorf("%s already exists; choose a new file name", dest)
		}
		return fmt.Errorf("create %s: %w", dest, err)
	}
	_ = f.Close()

	err = func() error {
		db, err := openDB(dbPath, "")
		if err != nil {
			return fmt.Errorf("open database %s: %w", dbPath, err)
		}
		defer db.Close()
		if _, err := db.Exec("VACUUM INTO ?", dest); err != nil {
			return fmt.Errorf("copy database: %w", err)
		}
		return nil
	}()
	if err != nil {
		_ = os.Remove(dest)
		return err
	}
	return os.Chmod(dest, 0o600)
}
