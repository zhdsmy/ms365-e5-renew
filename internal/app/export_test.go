package app

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"

	"github.com/zhdsmy/ms365-e5-renew/internal/config"
	"github.com/zhdsmy/ms365-e5-renew/internal/graph"
	"github.com/zhdsmy/ms365-e5-renew/internal/notify"
)

// TestAccount is an account saved by WriteTestAccounts.
type TestAccount struct {
	Name     string
	Auth     graph.AuthMode
	Username string
	ClientID string
	Tenant   string
	Secret   string
}

// StateFile and AccountState are the state.json format of earlier releases.
// SaveTestState and LoadTestState use them to seed and read the database.
type (
	StateFile    = stateFile
	AccountState = accountJSON
)

// StateSchemaVersion is the version of state.json in earlier releases.
const StateSchemaVersion = stateFileVersion

// WriteTestAccounts saves accounts in cfg.Database, encrypted with
// cfg.EncryptionKey, as AddAccount does.
func WriteTestAccounts(cfg *config.Config, accounts ...TestAccount) error {
	box, err := newSecretBox(cfg.EncryptionKey)
	if err != nil {
		return err
	}
	st, err := openStore(cfg.Database)
	if err != nil {
		return err
	}
	defer st.close()
	for _, a := range accounts {
		sa := storedAccount{
			Name: a.Name, Auth: a.Auth, Username: a.Username,
			ClientID: a.ClientID, Tenant: a.Tenant, Secret: box.seal(a.Name, a.Secret),
		}
		if err := st.insertAccount(sa, accountState{}); err != nil {
			return err
		}
	}
	return nil
}

// SaveTestState writes the state, rounds and day counters in sf to
// cfg.Database. The accounts must exist there.
func SaveTestState(cfg *config.Config, sf *StateFile) error {
	st, err := openStore(cfg.Database)
	if err != nil {
		return err
	}
	defer st.close()
	return st.tx(func(tx *sql.Tx) error {
		for _, name := range slices.Sorted(maps.Keys(sf.Accounts)) {
			a := sf.Accounts[name]
			var n int
			if err := tx.QueryRow("SELECT COUNT(*) FROM accounts WHERE name = ?", name).Scan(&n); err != nil {
				return err
			}
			if n == 0 {
				return fmt.Errorf("account %q is not saved", name)
			}
			if err := saveStateTx(tx, name, accountState{
				LastRoundID: a.LastRoundID, NextRunAt: timePtr(a.NextRunAt), Pause: a.Pause,
				AutoPauseCount: a.AutoPauseCount, Subscriptions: a.Subscriptions,
			}); err != nil {
				return err
			}
			for _, r := range a.Rounds {
				if err := insertRoundTx(tx, name, r); err != nil {
					return err
				}
			}
			for day, c := range a.Days {
				if err := saveDayTx(tx, name, day, c); err != nil {
					return err
				}
			}
		}
		return nil
	})
}

// LoadTestState reads the state, rounds and day counters of every account
// in cfg.Database.
func LoadTestState(cfg *config.Config) (*StateFile, error) {
	st, err := openStore(cfg.Database)
	if err != nil {
		return nil, err
	}
	defer st.close()
	data, err := st.load()
	if err != nil {
		return nil, err
	}
	sf := &StateFile{Version: StateSchemaVersion, Accounts: map[string]*AccountState{}}
	for _, a := range data.Accounts {
		sf.Accounts[a.Account.Name] = &AccountState{
			LastRoundID:    a.State.LastRoundID,
			NextRunAt:      UTCPtr(a.State.NextRunAt),
			Pause:          a.State.Pause,
			AutoPauseCount: a.State.AutoPauseCount,
			Days:           a.Days,
			Rounds:         a.Rounds,
			Subscriptions:  a.State.Subscriptions,
		}
	}
	return sf, nil
}

// AccountRowCounts returns how many rows of each table belong to the account
// name in cfg.Database.
func AccountRowCounts(cfg *config.Config, name string) (map[string]int, error) {
	st, err := openStore(cfg.Database)
	if err != nil {
		return nil, err
	}
	defer st.close()
	out := map[string]int{}
	for table, col := range map[string]string{
		"accounts": "name", "rounds": "account", "day_counters": "account", "notify_overrides": "account",
	} {
		var n int
		if err := st.db.QueryRow("SELECT COUNT(*) FROM "+table+" WHERE "+col+" = ?", name).Scan(&n); err != nil {
			return nil, err
		}
		out[table] = n
	}
	return out, nil
}

// WriteLegacyAccounts writes accounts.json of earlier releases next to
// cfg.Database, with the secrets encrypted with key.
func WriteLegacyAccounts(cfg *config.Config, key string, accounts ...TestAccount) error {
	box, err := newSecretBox(key)
	if err != nil {
		return err
	}
	f := accountsFile{Version: accountsFileVersion, Accounts: []storedAccount{}}
	for _, a := range accounts {
		f.Accounts = append(f.Accounts, storedAccount{
			Name: a.Name, Auth: a.Auth, Username: a.Username,
			ClientID: a.ClientID, Tenant: a.Tenant, Secret: box.seal(a.Name, a.Secret),
		})
	}
	raw, err := json.Marshal(f)
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(filepath.Dir(cfg.Database), accountsFileName), raw, 0o600)
}

// WriteRawNotifySettings stores global as the saved notification settings
// and each target JSON as a custom override for its account, byte for byte,
// as an earlier release could have written them.
func WriteRawNotifySettings(cfg *config.Config, global string, targets map[string]string) error {
	st, err := openStore(cfg.Database)
	if err != nil {
		return err
	}
	defer st.close()
	return st.tx(func(tx *sql.Tx) error {
		if _, err := tx.Exec("INSERT INTO settings (key, value) VALUES (?, ?)", settingNotify, global); err != nil {
			return err
		}
		for name, target := range targets {
			if _, err := tx.Exec("INSERT INTO notify_overrides (account, mode, target) VALUES (?, ?, ?)",
				name, notify.ModeCustom, target); err != nil {
				return err
			}
		}
		return nil
	})
}

// IntegrityCheck runs PRAGMA integrity_check on the database at path.
func IntegrityCheck(path string) (string, error) {
	db, err := openDB(path, "")
	if err != nil {
		return "", err
	}
	defer db.Close()
	var out string
	err = db.QueryRow("PRAGMA integrity_check").Scan(&out)
	return out, err
}

// DowngradeResults stores raw as the results of round id of account name and
// sets the schema version to 1, like a database written before migration 0002.
func DowngradeResults(cfg *config.Config, name string, id int, raw string) error {
	db, err := openDB(cfg.Database, "")
	if err != nil {
		return err
	}
	defer db.Close()
	if _, err := db.Exec("UPDATE rounds SET results = ? WHERE account = ? AND id = ?", raw, name, id); err != nil {
		return err
	}
	_, err = db.Exec("PRAGMA user_version = 1")
	return err
}
