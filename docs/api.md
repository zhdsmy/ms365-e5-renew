# HTTP API contract

This file and `docs/fixtures/` are the contract between the Go backend and the
web frontend. Neither side changes them; propose changes instead.

## General

- All API routes are under `/api/`. The frontend is served from `/` by the
  same process. Responses are `application/json; charset=utf-8`.
- The frontend uses hash routing and relative URLs (`api/overview`, Vite
  `base: './'`), so it works behind a path prefix.
- Times are RFC 3339 strings in UTC (`2026-11-30T14:43:44Z`). Durations are
  integer milliseconds (`elapsed_ms`). Absent values are `null`, never omitted.
- Errors use any non-2xx status with body
  `{"error": "<code>", "message": "<en text>", "params"?: { ... }}`. `message`
  is English fallback text; the frontend maps `error` (and optional `params`
  such as `code`, `cause`, `status`, `oauth_error`, `limit`) to localized UI
  text and falls back to `message` for unknown codes. `params` is omitted when
  empty.
  Codes: `unauthorized` (401, missing token), `invalid_token` (401, wrong token),
  `not_found` (404, unknown route), `account_not_found` (404, unknown account),
  `busy` (409), `paused` (409), `method_not_allowed` (405, with an `Allow`
  header), `sign_in_failed` (422 or 502), `transit_key_changed` (409),
  `internal` (500), and 400 validation codes (`bad_request`, `invalid_json`,
  `trailing_json`, `body_too_large`, `body_read_failed`, `invalid_enabled`,
  `invalid_account_name`, `account_exists`, `invalid_auth`, `invalid_username`,
  `invalid_client_id`, `invalid_tenant`, `secret_required`, `secret_empty`,
  `secret_too_long`, `secret_unreadable`, `no_changes`, `invalid_notify_mode`,
  `invalid_notify_locale`, `invalid_notify_channel`, `invalid_bark_url`,
  `invalid_telegram_token`, `invalid_telegram_chat_id`,
  `invalid_telegram_api_url`, `telegram_incomplete`, `notify_disabled`,
  `notify_no_channel`, `invalid_retention_rounds`,
  `invalid_retention_days`).

## Authentication

- When the server has an admin token configured, every `/api/*` route except
  `GET /api/health` requires `Authorization: Bearer <token>`. A missing token
  returns 401 `unauthorized` (`Admin token required`); a wrong token returns
  401 `invalid_token` (`Incorrect admin token`). `GET /api/health` reports
  `auth_required`.
- The frontend asks for the token on 401, keeps it in `localStorage` until
  logout or the next 401, and offers a logout that clears it. No cookies.

## Security headers (set by the backend on every response)

`Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
The frontend must not load anything from other origins (no CDN fonts or scripts).

## Types

```text
Counters      { rounds, requests, ok, rejected, transient: int }

TokenError    { code: string,              // AADSTS code, OAuth error, "http_unavailable",
                                           // "http_error", "timeout", "network", "canceled"
                reason: string,            // English fallback text
                params?: object }          // omitted when empty, e.g. { status, oauth_error }

Pause         { code: string,              // "AADSTS50126", "all_rejected", "probe_no_ok", "manual", ...
                reason: string,            // English fallback text, or operator free text ("" if blank) for manual
                params?: object,           // omitted when empty, e.g. { rejected: int } for all_rejected
                since: time,
                auto_resume_at: time|null } // null for manual pauses

RoundSummary  { id: int,                   // increases per account
                started_at: time, finished_at: time,
                requests, ok, rejected, transient: int,
                token_error: TokenError|null }

Result        { endpoint: int,             // catalog ID; paths never leave the server
                permission: string,        // Graph permission the endpoint needs
                method: "GET"|"PUT",
                status: int,               // 0 when no HTTP response
                outcome: "ok"|"rejected"|"transient",
                code: string,              // Graph error code, AADSTS code, "timeout", "network",
                                           // "canceled", "token", or ""
                elapsed_ms: int }

Round         RoundSummary + { results: [Result] }

AccountSummary{ name: string,
                username: string,          // masked, e.g. "ad***@contoso.onmicrosoft.com"
                auth: "password"|"client_secret",
                state: "idle"|"running"|"paused",
                next_run_at: time|null,    // null while running or paused
                last_round: RoundSummary|null,
                pause: Pause|null,         // non-null exactly when state = "paused"
                today: Counters }

EndpointStat  { endpoint: int, permission: string, method: "GET"|"PUT",
                calls, ok, rejected, transient: int,
                avg_ms: int,
                last_status: int, last_code: string, last_at: time|null }

EndpointCounts { password: int,             // endpoints a password account calls from
                 client_secret: int }       // endpoints a client_secret account calls from

EndpointPermissions { password: [string],   // delegated Graph permissions, sorted
                      client_secret: [string] } // application Graph permissions, sorted

NotifyEvents  { paused, resumed, resume_failed: bool }

SecretURL     { set: bool,
                hint: string,              // "" when unset; otherwise host, plus "/…" and the
                                           // last 4 characters when the rest of the URL is long
                                           // enough. The full URL is never returned.
                enabled: bool }            // false when switched off: kept, but nothing is sent

TelegramChannel { set: bool,               // bot token and chat ID are saved
                  token_hint: string,      // "…" + last 4 characters, or ""; the token is never returned
                  chat_id: string,
                  api_url: string,         // "" means https://api.telegram.org
                  enabled: bool }

NotifyTarget  { bark: SecretURL, telegram: TelegramChannel, events: NotifyEvents }

AccountNotify { name: string,
                mode: "inherit"|"off"|"custom",
                target: NotifyTarget }     // the account's own target; used only when mode = "custom"

NotifySettings{ source: "config"|"saved",  // "config" until the first save, then "saved"
                locale: "en"|"zh-CN"|"zh-TW"|"ja", // push notification language; defaults to "en"
                global: NotifyTarget,
                accounts: [AccountNotify] } // every account, in the order added

NotifyUpdate  { bark_url?: string|null,
                telegram_bot_token?: string|null,
                telegram_chat_id?: string|null,
                telegram_api_url?: string|null,
                bark_enabled?: bool|null,
                telegram_enabled?: bool|null,
                events?: NotifyEvents|null }
                                           // missing or null keeps the stored value; "" clears it.
                                           // A cleared channel is switched back on.

GlobalNotifyUpdate  NotifyUpdate + { locale?: "en"|"zh-CN"|"zh-TW"|"ja"|null }

NotifyTestRequest  NotifyUpdate + { account?: string,
                                     channel?: "bark"|"telegram" }

ChannelResult { channel: "bark"|"telegram", ok: bool,
                status: int,               // 0 when no HTTP response
                error: string,             // "" when ok; never contains the URL or token
                detail: string }           // the service's own error text (Telegram's
                                           // "description"), else ""

Subscription  { sku: string,               // Graph skuPartNumber, e.g. "DEVELOPERPACK_E5"
                status: string,            // Graph value as is: "Enabled", "Warning", "Suspended",
                                           // "LockedOut", "Deleted", or a newer value
                is_trial: bool,
                total_licenses: int,
                created_at: time|null,
                next_lifecycle_at: time|null } // when the status changes next unless renewed;
                                           // for "Enabled" this is the expiry

QueryError    { code: string,              // Graph error code, AADSTS code, "timeout", "network",
                                           // "token", "decode", ...
                reason: string,            // English fallback text
                params?: object }          // omitted when empty, e.g. { status, outcome }

Subscriptions { enabled: bool,             // the lookup is on for this account; off by default
                checked_at: time|null,     // when Graph was read; null when enabled = false
                subscriptions: [Subscription], // [] when enabled = false or on error
                error: QueryError|null }

TransitKey    { kid: string,               // changes on every restart
                public_key: string }       // base64url without padding: 65-byte uncompressed P-256 point

SealedSecret  { kid: string,               // the TransitKey.kid used to seal
                epk: string,               // base64url: the browser's one-time 65-byte P-256 public key
                iv: string,                // base64url: 12 bytes
                ct: string }               // base64url: AES-256-GCM ciphertext followed by the 16-byte tag

AccountInput  { name: string,
                auth: "password"|"client_secret",
                username: string,          // password: the refresh account; client_secret: the user
                                           // whose data the app reads
                client_id: string,         // GUID
                tenant: string,            // "" = default: "organizations" for password,
                                           // the domain after "@" for client_secret
                secret: SealedSecret }     // the password or client secret

AccountUpdate { username?: string|null, client_id?: string|null, tenant?: string|null,
                secret?: SealedSecret|null } // missing or null keeps the stored value;
                                           // tenant "" switches back to the default

Retention     { rounds: int,               // newest rounds kept per account
                days: int }                // days of daily counters kept, today included

RetentionSettings Retention + { defaults: Retention, min: Retention, max: Retention }

RetentionUpdate { rounds?: int|null, days?: int|null } // missing or null keeps the stored value
```

Outcome meaning: `ok` is 2xx; `rejected` is 4xx other than 429, or a
permanent sign-in failure; `transient` is 5xx, 429 after retries, timeout or
network failure. Transient results never pause an account.

## Routes

| Route | Response |
|---|---|
| `GET /api/health` (no auth) | `{ ok: true, version: string, commit: string, auth_required: bool }`. `commit` is the short git commit the binary was built from, `""` when the build did not set it. |
| `GET /api/overview` | `{ version, commit, started_at: time, now: time, timezone: string, today: Counters, yesterday: Counters, accounts: [AccountSummary] }` |
| `GET /api/transit-key` | `TransitKey`. See [Accounts](#accounts). |
| `POST /api/accounts` body `AccountInput` | 201 `AccountSummary` (state `idle`, `next_run_at` within 10 s). Signs in once before saving; see [Accounts](#accounts). |
| `GET /api/accounts/{name}` | `{ account: AccountSummary, last_round: Round\|null, recent_rounds: [RoundSummary], endpoint_stats: [EndpointStat] }` |
| `PUT /api/accounts/{name}` body `AccountUpdate` | 200 `AccountSummary`. Signs in once with the merged settings before saving. A running round is canceled and not counted. An automatic pause is cleared; a manual pause is kept. Unless paused, `next_run_at` is within 10 s. 400 `no_changes` when no field is given. |
| `DELETE /api/accounts/{name}` | 204, no body. Cancels a running round and deletes the account, its state, round history, subscription switch and notification override. |
| `POST /api/accounts/{name}/pause` body `{ reason?: string }` | 200 `AccountSummary` (pause code `manual`, `reason` kept as typed or `""` when blank, `auto_resume_at` null). Pausing a paused account keeps the existing pause. |
| `POST /api/accounts/{name}/resume` | 200 `AccountSummary` (state `idle`, `next_run_at` within 10 s; or state `running` if a round is in progress, and that round decides the next run). 409 `busy` is not used here. |
| `POST /api/accounts/{name}/run` | 202 `AccountSummary` (state `running` or `idle` with `next_run_at` ≈ now). 409 `busy` while a round runs, 409 `paused` while paused. |
| `GET /api/accounts/{name}/subscriptions` | 200 `Subscriptions`. See [Subscriptions](#subscriptions). |
| `PUT /api/accounts/{name}/subscriptions` body `{ enabled: bool }` | 200 `Subscriptions`. Turns the lookup on or off for the account and saves it in the database. 400 `invalid_enabled` when `enabled` is missing. |
| `GET /api/endpoints` | `{ source: "private"\|"example", counts: EndpointCounts, permissions: EndpointPermissions }`. Describes the compiled endpoint catalog without its paths; `source` is `example` when the binary was built without a private catalog. |
| `GET /api/notify` | `NotifySettings` |
| `PUT /api/notify` body `GlobalNotifyUpdate` | 200 `NotifySettings`. Updates the global target and/or push language. |
| `PUT /api/accounts/{name}/notify` body `NotifyUpdate + { mode }` | 200 `NotifySettings`. Sets the account's mode and updates its own target. |
| `GET /api/retention` | `RetentionSettings`. See [Storage](#storage). |
| `PUT /api/retention` body `RetentionUpdate` | 200 `RetentionSettings`. Saves the limits and deletes the history they no longer keep. 400 `no_changes` when no field is given, `invalid_retention_rounds` or `invalid_retention_days` with `params: { min, max }` when a value is out of range. |
| `POST /api/notify/test` body `NotifyTestRequest` | 200 `{ results: [ChannelResult] }`. Sends a test event to the effective target of `account` (global for `inherit`, its own target for `custom`), or to the global target when `account` is missing or `""`. The `NotifyUpdate` fields are unsaved edits applied to that target for this test only (ignored for `inherit`); nothing is saved. `channel` tests only that channel, even when it is switched off; without it, every channel that is switched on is tested. 400 `notify_disabled` when that account's mode is `off`, `notify_no_channel` when nothing is left to send to, `invalid_notify_channel` for an unknown `channel`, and the `NotifyUpdate` validation codes. |

- `today` and `yesterday` use calendar days in `timezone`.
- `recent_rounds` is newest first: every round kept, at most `rounds` of
  `GET /api/retention` (default 50). `endpoint_stats` aggregates the same
  rounds and is sorted by `endpoint`.
- Unknown `{name}` returns 404 `account_not_found`. Request bodies over 4 KiB
  return 400 `body_too_large` with `params: { limit: 4096 }`.
- The frontend polls `GET /api/overview` and the open account detail every
  10 seconds while the page is visible. There is no push channel.

### Accounts

- Accounts are added, changed and deleted only through these routes. The
  config file has no accounts.
- Accounts are saved in the database (see [Storage](#storage)).
  Each password or client secret is encrypted with AES-256-GCM: the key is
  HKDF-SHA256 of the config's `encryption_key` (empty salt, info
  `ms365-e5-renew accounts v1`, 32 bytes), the nonce is 12 random bytes, and
  the additional data is the account name. Other fields are stored as plain
  text. When `encryption_key` cannot decrypt a saved account, the service
  does not start.
- The browser encrypts the password or client secret before sending it:
  1. It reads `GET /api/transit-key`. The service makes this P-256 key pair
     at startup and keeps it only in memory.
  2. It makes a one-time P-256 key pair and derives the ECDH shared secret
     (the 32-byte x coordinate) with `public_key`.
  3. HKDF-SHA256 of the shared secret (empty salt, info
     `ms365-e5-renew transit v1`, 32 bytes) is the AES-256-GCM key.
  4. It encrypts the UTF-8 secret with a random 12-byte IV and the UTF-8
     additional data `<kid>:<name>`, where `name` is the account being added
     or changed. `epk` is its one-time public key.
- A `kid` that is not the current one returns 409 `transit_key_changed`
  (the service restarted). The frontend reads the key again and retries
  once. A secret that does not decrypt returns 400 `bad_request`.
- WebCrypto needs a secure context: HTTPS, or `http://localhost` and
  `http://127.0.0.1`. On other plain-HTTP origins the frontend seals with a
  plain-JavaScript implementation of the same steps and shows a warning: the
  secret stays encrypted, but the admin token and the page itself do not.
- Before saving, `POST` and `PUT` sign in once with the new settings, with
  a 20-second limit. On failure nothing is saved:
  - 422 `sign_in_failed` when Microsoft rejects the sign-in, with
    `params: { code: "<AADSTS or OAuth code>" }` and English fallback message
    `<code>: <reason>`, such as `AADSTS50126: Incorrect username or password`.
  - 502 `sign_in_failed` when the sign-in endpoint cannot be reached or
    fails temporarily, with `params: { cause, status?, oauth_error? }`.
- Validation (HTTP 400 with specific error codes):
  - `name` matches `^[a-z0-9][a-z0-9_-]{0,31}$` (`invalid_account_name`) and is
    not taken (`account_exists`). It cannot be changed.
  - `auth` is `password` or `client_secret` (`invalid_auth`). It cannot be changed.
  - `username` has one `@`, no whitespace, and at most 256 characters (`invalid_username`).
  - `client_id` is a GUID (`invalid_client_id`).
  - `tenant` is `""` or matches `^[A-Za-z0-9][A-Za-z0-9.-]{0,253}$` (`invalid_tenant`).
  - The decrypted secret is present (`secret_required`), not blank (`secret_empty`),
    and at most 1024 bytes (`secret_too_long`, `params: { limit: 1024 }`). A client
    secret is trimmed; a password is kept as typed.
- Responses never contain a password or secret, and `username` stays
  masked. Logs name only the account.
- Account changes run one at a time; a second request waits for the first.

### Notifications

- Events: `paused` (automatic pause), `resumed` (auto-resume probe
  succeeded), `resume_failed` (auto-resume probe failed). Test events ignore
  the event switches.
- Channels: Bark (`POST` JSON `{ title, body, group }` to the Bark URL) and
  Telegram (`POST {api_url}/bot{token}/sendMessage` with `{ chat_id, text }`).
  A channel can be switched off with `*_enabled: false`; it keeps its
  settings and receives nothing.
- `locale` selects the language (`en`, `zh-CN`, `zh-TW`, `ja`; default `en`)
  used to render Bark and Telegram messages. Per-account notifications
  follow the global `locale`.
- An account in mode `inherit` uses the global target, `off` sends nothing,
  and `custom` uses the account's own target with its own event switches.
  The own target is kept while the mode is not `custom`.
- Settings are saved in the database. Until the first save, the global
  target comes from the config file's `notify` block with every event on and
  `locale: "en"`; after the first save the config block is ignored.
- The Bark URL and the Telegram API address must be `http` or `https` URLs
  with a host; otherwise 400 `invalid_bark_url` or `invalid_telegram_api_url`
  (a trailing `/` on the API address is removed). A bot token must look like
  `123456789:ABC-def` (`invalid_telegram_token`), and a chat ID must be a
  number or an `@username` (`invalid_telegram_chat_id`). The bot token and
  chat ID are set or cleared together (`telegram_incomplete`). Unsupported
  `locale` returns 400 `invalid_notify_locale`.

### Subscriptions

- The lookup is optional and off by default. While it is off, the backend
  does not call Graph for it.
- While it is on, the backend reads Microsoft Graph
  `GET /v1.0/directory/subscriptions` with the account's existing sign-in on
  every GET, and on the PUT that turns it on. No other credential or session
  is stored. There is no
  cache and no polling: the frontend loads it when the account page opens and
  on a manual refresh. The call is not part of a round and does not change any
  counter.
- Graph needs `Organization.Read.All` or `Directory.Read.All` with admin
  consent. A password account that is a plain member with no admin role can
  read it. Microsoft's docs list the Directory Readers role for delegated
  sign-in; assign it if Graph still returns 403 after consent.
- A sign-in or Graph failure still returns 200, with `subscriptions: []` and
  `error` set.
- `subscriptions` lists developer SKUs (`DEVELOPERPACK*`) first, then the
  others by `sku`.

### Storage

- All data is kept in one SQLite database, the config's `database` (mode
  0600): accounts, account state, round history, daily counters,
  notification settings and the retention limits. Deleting an account
  deletes its rows.
- `rounds` (10–500, default 50) is how many rounds each account keeps for
  `recent_rounds` and `endpoint_stats`. `days` (3–365, default 3) is how many
  days of daily counters each account keeps, today included; the API shows
  only today and yesterday. Lowering a value deletes the extra history at once.
- On the first start with an empty database, `accounts.json`, `state.json`
  and `notify.json` of earlier releases are imported from the database's
  directory in one transaction and renamed to `<name>.imported`. Imported
  rounds keep their counters but not their per-request results. If the
  import fails, the service does not start, and the database and the files
  are left unchanged.
- Results store the endpoint ID, never the Graph path. Upgrading a database
  written by 0.3.x clears the per-request results of its rounds (counters
  stay) and rebuilds the file with `VACUUM`, so `endpoint_stats` starts over.
- `ms365-e5-renew backup -c <config> <file>` copies the database to a new
  file (mode 0600) while the service runs. It does not overwrite a file.

## Fixtures

`docs/fixtures/*.json` are valid responses. The backend has a test that
decodes each into its response type with unknown fields rejected and
re-encodes it to the same JSON. The frontend uses them for its mock server.
`endpoints.json` describes the example catalog.

| File | Route |
|---|---|
| `health.json` | `GET /api/health` |
| `overview.json` | `GET /api/overview` |
| `account-main.json` | `GET /api/accounts/main` |
| `account-backup.json` | `GET /api/accounts/backup` (paused by a sign-in error) |
| `endpoints.json` | `GET /api/endpoints` |
| `error-unauthorized.json` | any route, 401 |
| `error-busy.json` | `POST /api/accounts/{name}/run`, 409 |
| `error-sign-in-failed.json` | `POST /api/accounts`, 422 |
| `transit-key.json` | `GET /api/transit-key` |
| `notify.json` | `GET /api/notify` (`main` inherits, `backup` has its own Bark URL) |
| `notify-test.json` | `POST /api/notify/test` (one channel ok, one failed) |
| `retention.json` | `GET /api/retention` (defaults) |
| `subscriptions-main.json` | `GET /api/accounts/main/subscriptions` |
