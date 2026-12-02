# ms365-e5-renew Web Frontend

English | [简体中文](README.zh-CN.md)

Management frontend built with React 19, TypeScript, Vite, Tailwind CSS 4, and `@cloudflare/kumo` (2.19.1). The Go backend embeds `web/dist` through `web/embed.go` and serves it at `/`.

## Development Mode (Built-in Mock API)

```bash
pnpm --dir web install
pnpm --dir web dev
```

`pnpm --dir web dev` starts the Vite dev server (default `http://127.0.0.1:5173/`) with the in-memory mock middleware (`web/mock/server.ts`), reading initial data directly from `../docs/fixtures/*.json`.

- UI actions (**Run now**, **Pause**, **Resume**) update account state in memory and simulate a completed round after a few seconds.
- The default mock Bearer token is `dev-token` (override with the `MOCK_TOKEN` environment variable).
- The UI supports four locales (`en`, `zh-CN`, `zh-TW`, `ja`), following the browser language on first visit (falling back to `en`) and persisting an explicit choice in `localStorage` under `ms365_e5_renew_locale`.

## Mock Controls

Three ways to control mock behavior in development mode:

1. **Dev mock popover in the top-right header** (visible only when `import.meta.env.DEV` is true; stripped from production builds):
   - `Require auth (401)`: requires `Authorization: Bearer dev-token` on all `/api/*` routes except `/api/health`, for testing the login page and sign-out flow.
   - `Empty account list`: makes `GET /api/overview` return an empty `accounts` array to test the first-run walk-through.
   - `Simulate API error (500)`: returns HTTP 500 on data and action endpoints to test initial load errors and non-blocking background refresh banners.
   - `Slow responses (+1.2s)`: adds a 1.2 s delay to `/api/*` responses to test loading states and skeletons.
   - `Reset data`: restores the in-memory state from `docs/fixtures`.
2. **Startup environment variables**:
   ```bash
   MOCK_UNAUTHORIZED=1 pnpm --dir web dev
   MOCK_EMPTY=1 pnpm --dir web dev
   MOCK_ERROR=1 pnpm --dir web dev
   MOCK_SLOW=1 pnpm --dir web dev
   ```
3. **Dev control endpoints**: `GET /__mock/config`, `POST /__mock/config`, `POST /__mock/reset`.

## Checks, Tests, and Build

```bash
# Type check + contract/unit tests
pnpm --dir web check

# Production build (outputs to web/dist and preserves web/dist/.gitkeep)
pnpm --dir web build

# Run Playwright end-to-end checks and generate multi-viewport light/dark contact sheets
pnpm --dir web screenshots -- --out /path/to/output

# Regenerate README screenshots under docs/screenshots/<locale>/ from the built web/dist
# (defaults to en and zh-CN; pass --locales en,zh-CN,zh-TW,ja or --locales all for others)
pnpm --dir web readme-shots
# Or inside web/: npm run readme-shots

# After changing the icon design, regenerate favicon, apple-touch-icon, and PWA icons under web/public (committed)
node web/scripts/icons.mjs
```

Docker and release builds run `pnpm --dir web install --frozen-lockfile && pnpm --dir web build`. The production bundle uses `base: './'` and hash routing so it can be served under any path prefix with no cross-origin requests.
