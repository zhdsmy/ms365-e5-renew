# ms365-e5-renew

[![CI](https://github.com/zhdsmy/ms365-e5-renew/actions/workflows/ci.yml/badge.svg)](https://github.com/zhdsmy/ms365-e5-renew/actions/workflows/ci.yml)

English | [简体中文](README.zh-CN.md)

Keeps Microsoft 365 E5 developer tenants active by calling Microsoft Graph on a random schedule. A single static Go binary with an embedded web status page, replacing the closed-source .NET application `Microsoft365_E5_Renew_X`.

See [docs/api.md](docs/api.md) for the HTTP API contract and [web/README.md](web/README.md) for frontend development details.

## Screenshots

All screenshots below are rendered from mock fixtures (no real tenants, accounts, or tokens) and can be regenerated with `npm run readme-shots` in `web/`.

| Overview (Light) | Overview (Dark) |
|---|---|
| ![Overview light](docs/screenshots/en/overview.png) | ![Overview dark](docs/screenshots/en/overview-dark.png) |

| Account Detail | Settings (Notifications) |
|---|---|
| ![Account detail](docs/screenshots/en/account.png) | ![Settings dialog](docs/screenshots/en/settings.png) |

| Add Account Walk-through | Mobile Overview (390 px) |
|---|---|
| ![Add account walk-through](docs/screenshots/en/add-account.png) | <p align="center"><img src="docs/screenshots/en/overview-mobile.png" alt="Mobile overview" width="240" /></p> |

## Web UI

- **Languages**: Supports English (`en`), Simplified Chinese (`zh-CN`), Traditional Chinese (`zh-TW`), and Japanese (`ja`). The first visit follows the browser language (falling back to English when none matches); selecting a language in the header or login page language menu (next to the appearance menu) saves the choice in the browser. Push notification language is configured separately in global notification settings.
- **Themes & PWA**: Supports Light, Dark, and System appearance modes, responsive desktop/mobile layouts, and installation as a Progressive Web App (`web/public/manifest.webmanifest`).
- **Build info & links**: The header version badge displays `v<version>` (or `v<version> · <commit>` linking to the GitHub commit when built with commit metadata) alongside a GitHub repository button, and both the app and login pages include a copyright footer.

## Quick Start

### Docker Compose (Recommended)

1. Copy the example and create a `.env` file next to it (never commit `.env`):

   ```sh
   cp compose.example.yaml compose.yaml
   printf 'ADMIN_TOKEN=%s\nENCRYPTION_KEY=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env
   chmod 600 .env
   ```

2. Start the service:

   ```sh
   docker compose up -d
   ```

3. Open the web UI and sign in with `ADMIN_TOKEN`. With no accounts yet, the overview walks you through adding the first one. Nothing else is done on the server.

The image has a built-in `/config/config.yaml` that reads `ADMIN_TOKEN` and `ENCRYPTION_KEY`, listens on `0.0.0.0:8080` inside the container and keeps its files in `/data`. `compose.example.yaml` uses a read-only root filesystem, a named volume for `/data`, and publishes no host ports. Put the container behind an HTTPS reverse proxy on a shared Docker network, or publish `127.0.0.1:8080:8080`. To change other settings, mount your own `config.yaml` (from [config.example.yaml](config.example.yaml)) over `/config/config.yaml`.

To build the image from source instead of pulling the prebuilt image, uncomment the `build:` block in [compose.example.yaml](compose.example.yaml). The [Dockerfile](Dockerfile) accepts build args `VERSION` (default `dev`) and `COMMIT` (short git commit, e.g. from `git rev-parse --short HEAD`), which are embedded in the binary and shown in the UI version badge. A source build uses the example endpoint catalog unless you pass your own; see [Endpoint Catalog](#endpoint-catalog).

Back up `ENCRYPTION_KEY` together with the database (see [Data and Backups](#data-and-backups)). Without it the saved accounts cannot be read, and the service does not start until you restore the key or move the database away and add the accounts again.

### Local Binary

```sh
# Build the frontend first (see web/README.md), then build the binary:
CGO_ENABLED=0 go build -trimpath \
  -ldflags "-s -w -X main.version=$(git describe --tags --always | sed 's/^v//') -X main.commit=$(git rev-parse --short HEAD)" \
  -o bin/ms365-e5-renew ./cmd/ms365-e5-renew

cp config.example.yaml config.yaml   # set admin_token and encryption_key
./bin/ms365-e5-renew run -c config.yaml
```

This build uses the example endpoint catalog; see [Endpoint Catalog](#endpoint-catalog) to use your own. The `-ldflags` option is optional: without it, `version` defaults to `dev` and `commit` is empty. If the frontend has not been built yet, `/` serves a plain-text `frontend not built` page while `/api/*` works normally.

## Configuration

See [config.example.yaml](config.example.yaml) for all keys. `${ENV_VAR}` placeholders in YAML scalar values are expanded from the environment (commented lines are ignored).

| Key | Default | Description |
|---|---|---|
| `listen` | `127.0.0.1:8080` | HTTP listen address. Non-loopback addresses require `admin_token`. |
| `admin_token` | `""` | Bearer token for `/api/*` (except `GET /api/health`). Compared in constant time. |
| `encryption_key` | required | At least 32 characters. Encrypts the passwords and client secrets saved in the database. |
| `timezone` | `$TZ`, else `UTC` | IANA time zone used for `today` / `yesterday` calendar-day rollovers. Leading `:` in `TZ` is stripped and invalid `TZ` falls back to `UTC` with a warning; an invalid `timezone` in YAML is rejected. |
| `database` | `ms365-e5-renew.db` (`/data/ms365-e5-renew.db` in Docker) | SQLite database with the accounts, schedules, pause timers, round history, day counters and notification settings. Checked for writability at startup; container sets `WORKDIR /data`. Replaces `state_file`; a config that still has `state_file` is rejected. |
| `interval_min` | `1000s` | Minimum random delay after a round finishes. |
| `interval_max` | `2000s` | Maximum random delay after a round finishes (`uniform[interval_min, interval_max)`). |
| `resume_after` | `24h` | Base delay before an automatic pause runs one auto-resume probe (`resume_after * 2^(n-1)`, capped at 7 days). |
| `concurrency` | `8` | Maximum concurrent Graph requests per round. |
| `notify.bark_url` | `""` | Optional Bark push URL (`https://api.day.app/<key>`). Initial value only; see below. |

The config file has no accounts. A config with an `accounts` block is rejected at startup.

Notifications are configured in the web UI: global channels, event switches, and push notification language (`en`, `zh-CN`, `zh-TW`, `ja`) under **Settings** (the gear icon), and per-account overrides (`inherit`, `off`, or `custom` with the account's own channels and event switches) on each account page. Only Bark and Telegram are supported (there is no webhook channel). Each channel is saved, switched on or off, and tested on its own; a test uses the current form values and saves nothing. Settings are stored in the database; after the first save, the `notify` block in `config.yaml` is ignored. The API never returns a saved Bark URL or bot token, only a short hint.

Telegram needs a bot token from `@BotFather` and a chat ID (your user ID, a negative group ID, or `@channelname`); send the bot a message first. If the server cannot reach `api.telegram.org` (for example in mainland China), set the optional API address to your own reverse proxy of the Bot API, or set `HTTPS_PROXY` for the container. The proxy sees the bot token.

The account page has an optional E5 subscription card, off by default. When it is switched on, the backend reads `GET /v1.0/directory/subscriptions` with the account's existing sign-in and shows each subscription's status, expiry and license count. It stores no other credential or session; the switch is saved in the database. Graph needs `Directory.Read.All` (already granted below) or `Organization.Read.All`. A password account that is a plain member with no admin role can read it; if Graph still returns 403, assign the Directory Readers role. The card also links to the Microsoft 365 Developer Program page, which is authoritative.

## Accounts

Accounts are added, changed and deleted in the web UI. Adding one is a six-step walk-through (`#/add`), shown on the overview while there are no accounts and later opened with **Add account** above the account list: the three accounts below, choosing `password` or `client_secret` (with how many endpoints each calls), preparing the refresh account (license, first password change, security defaults), registering the app, granting permissions with admin consent, and the form with fixes for common AADSTS codes. A failed sign-in shows the fix for its code. **Edit credentials** and **Delete** are in each account row's `⋯` menu and on the account page.

An E5 developer tenant has three accounts that are easy to mix up:

- The creator account joined the Microsoft 365 Developer Program, often a personal Microsoft account (Outlook, Hotmail). Sign in to the developer dashboard with this account.
- The admin account is the tenant's global admin, `admin@<tenant>.onmicrosoft.com`. It manages the tenant and its users.
- The refresh account is the one this service signs in with. It can be a separate plain member with no admin role.

How the password or client secret is protected:

- Before anything is saved, the service signs in once with the new details. A failed sign-in saves nothing and shows the AADSTS code.
- The browser encrypts the secret before sending it (ECDH P-256, HKDF-SHA256, AES-256-GCM) to a key the service makes at each start and keeps only in memory. The ciphertext is bound to the account name.
- The database (mode 0600) stores each secret encrypted with AES-256-GCM under a key derived from `encryption_key`. Other fields are plain text.
- Responses and logs never contain the secret, and usernames are masked.
- Over plain HTTP the page still encrypts the secret, with a bundled JavaScript implementation, but warns that the admin token and the page itself are unprotected. Use HTTPS.

The details are in the Accounts section of [docs/api.md](docs/api.md).

## Data and Backups

All data is in one SQLite file, the `database` key (mode 0600, with `-wal` and `-shm` files next to it while the service runs). Deleting an account deletes its history.

How much history it keeps is set on the **Data retention** tab of the **Settings** dialog (the gear icon): rounds per account (10–500, default 50), used on account pages and for endpoint statistics, and days of daily counts (3–365, default 3, today included). Lowering a value deletes the older history when you save.

Upgrading from 0.2.x: the built-in Docker config already sets `database`; in your own config, replace `state_file` with `database` in the same directory. On the first start with an empty database, the service imports `accounts.json`, `state.json` and `notify.json` from that directory in one transaction and renames them to `*.imported`. If the import fails, the service does not start, and the database and the files are left unchanged.

Upgrading from 0.3.x: the first start clears the per-request results of the stored rounds, because they named Graph paths, and compacts the database file. Round and daily counts stay; endpoint statistics start over.

To back up while the service runs, copy the database to a new file, then copy that file off the host together with `ENCRYPTION_KEY`:

```sh
docker compose exec ms365-e5-renew /ms365-e5-renew backup -c /config/config.yaml /data/backup-2026-12-01.db
docker compose cp ms365-e5-renew:/data/backup-2026-12-01.db .
```

Do not copy the `.db` file of a running service directly. To restore, stop the service and put the backup at the `database` path, with no `-wal` or `-shm` files next to it.

## CLI Subcommands

- `run -c config.yaml`: run the renewal scheduler and HTTP server (graceful shutdown on `SIGINT`/`SIGTERM`, waiting up to 30 s for in-flight rounds; a second signal exits immediately).
- `backup -c config.yaml <file>`: copy the database to a new file (mode 0600). Safe while the service runs; an existing file is not overwritten.
- `healthcheck [--url http://127.0.0.1:8080/api/health]`: probe `/api/health` and exit `0` or `1` (used by the distroless `HEALTHCHECK`).
- `version`: print the build version, formatted as `<version> (<commit>)` when built with `main.commit` set (otherwise `<version>`).

## Azure App Registration Permissions

Grant the Microsoft Graph permissions below in Entra ID (Azure AD) and click **Grant admin consent** (`AADSTS65001` occurs when consent is missing). For `auth: password` (ROPC), also enable **Authentication -> Allow public client flows** (`AADSTS7000218`); ROPC accounts cannot have MFA enabled (`AADSTS50076`).

The summary below is for the release images, which embed a private endpoint catalog (see [Endpoint Catalog](#endpoint-catalog)). The **Add account** walk-through lists the permissions of the build you run.

<!-- BEGIN:PERMISSIONS -->
- **Delegated (`auth: password`, 34 endpoints, 14 permissions)**: `BookingsAppointment.ReadWrite.All`, `Calendars.Read`, `Contacts.Read`, `Directory.Read.All`, `Files.Read.All`, `Files.ReadWrite.All`, `Group.Read.All`, `Mail.Read`, `MailboxSettings.Read`, `People.Read.All`, `Presence.Read.All`, `Sites.Read.All`, `Tasks.ReadWrite`, `User.Read.All`
- **Application (`auth: client_secret`, 24 endpoints, 10 permissions)**: `BookingsAppointment.ReadWrite.All`, `Calendars.Read`, `Contacts.Read`, `Directory.Read.All`, `Files.Read.All`, `Files.ReadWrite.All`, `Mail.Read`, `MailboxSettings.Read`, `Sites.Read.All`, `User.Read.All`
<!-- END:PERMISSIONS -->


## Endpoint Catalog

Each round calls a random sample of the endpoints in the catalog compiled into the binary. The endpoint paths are not published: results, endpoint statistics, the API and the web UI name each endpoint by its catalog number and the permission it needs (for example `#07 · Mail.Read`), and the database stores only these.

- Release images embed a private catalog, encoded so that its paths do not appear as plain text in the binary. This is obfuscation, not encryption.
- A build without a private catalog uses [internal/graph/catalog.example.json](internal/graph/catalog.example.json), a small example with 7 endpoints. The service then logs `catalog=example` at startup, and the **Add account** walk-through shows a notice.
- To build with your own catalog, write a JSON file in the format of the example and keep it outside the repository. Each entry has a stable positive `id`, a `path`, `method` (`GET` or `PUT`), optional `beta` and `app_only`, and the `permission` it needs; at least one entry must be `app_only`. Pass the file at build time:

  ```sh
  # Docker image: the file is a build secret and does not end up in any image layer.
  docker buildx build --secret id=catalog,src=/path/to/catalog.json \
    --build-arg CATALOG_SHA256="$(sha256sum /path/to/catalog.json | cut -d' ' -f1)" .

  # Local binary: internal/graph/catalog.private.bin is git-ignored.
  go run ./cmd/catalogenc < /path/to/catalog.json > internal/graph/catalog.private.bin
  CGO_ENABLED=0 go build -trimpath -tags privatecatalog -o bin/ms365-e5-renew ./cmd/ms365-e5-renew
  ```

  Change `CATALOG_SHA256` whenever the file changes: build secrets do not invalidate the Docker build cache.

## Migrating from `Microsoft365_E5_Renew_X`

Add each account from the legacy `EXAccount.csv` with **Add account**, then delete the plaintext CSV.

## Acknowledgements

Thanks to [SundayRX](https://github.com/SundayRX), the author of `Microsoft365_E5_Renew_X`, which this project was written to replace, and to [hongyonghan](https://github.com/hongyonghan) for its Docker version, [Docker_Microsoft365_E5_Renew_X](https://github.com/hongyonghan/Docker_Microsoft365_E5_Renew_X). ms365-e5-renew is an independent rewrite and contains none of their code.

## License

[MIT](LICENSE)
