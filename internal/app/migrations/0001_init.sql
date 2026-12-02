-- Accounts in saved order: settings (secret sealed with encryption_key) and
-- the scheduler state that survives restarts.
CREATE TABLE accounts (
    name             TEXT    PRIMARY KEY,
    position         INTEGER NOT NULL UNIQUE,
    auth             TEXT    NOT NULL,
    username         TEXT    NOT NULL,
    client_id        TEXT    NOT NULL,
    tenant           TEXT    NOT NULL,
    secret           TEXT    NOT NULL,
    last_round_id    INTEGER NOT NULL DEFAULT 0,
    next_run_at      TEXT,
    pause            TEXT,
    auto_pause_count INTEGER NOT NULL DEFAULT 0,
    subscriptions    INTEGER NOT NULL DEFAULT 0
) STRICT;

-- One row per retained round. results is the JSON array of per-request
-- outcomes: it is always read and written with its round.
CREATE TABLE rounds (
    account     TEXT    NOT NULL REFERENCES accounts (name) ON DELETE CASCADE,
    id          INTEGER NOT NULL,
    started_at  TEXT    NOT NULL,
    finished_at TEXT    NOT NULL,
    requests    INTEGER NOT NULL,
    ok          INTEGER NOT NULL,
    rejected    INTEGER NOT NULL,
    transient   INTEGER NOT NULL,
    token_error TEXT,
    results     TEXT    NOT NULL,
    PRIMARY KEY (account, id)
) STRICT, WITHOUT ROWID;

-- Daily counters; day is YYYY-MM-DD in the configured time zone.
CREATE TABLE day_counters (
    account   TEXT    NOT NULL REFERENCES accounts (name) ON DELETE CASCADE,
    day       TEXT    NOT NULL,
    rounds    INTEGER NOT NULL,
    requests  INTEGER NOT NULL,
    ok        INTEGER NOT NULL,
    rejected  INTEGER NOT NULL,
    transient INTEGER NOT NULL,
    PRIMARY KEY (account, day)
) STRICT, WITHOUT ROWID;

-- Per-account notification overrides; target is a JSON notify.Target.
CREATE TABLE notify_overrides (
    account TEXT PRIMARY KEY REFERENCES accounts (name) ON DELETE CASCADE,
    mode    TEXT NOT NULL,
    target  TEXT NOT NULL
) STRICT;

-- Global settings as JSON values: notify, retention, imported_json.
CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
) STRICT;
