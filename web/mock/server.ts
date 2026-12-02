import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { LOCALES, type Locale } from "../src/i18n/locales.ts";
import type {
  AccountDetailResponse,
  AccountSummary,
  ApiErrorBody,
  AuthType,
  Counters,
  EndpointsResponse,
  HealthResponse,
  NotifyMode,
  NotifySettingsResponse,
  NotifyTarget,
  NotifyTestResponse,
  OverviewResponse,
  RetentionResponse,
  SubscriptionsResponse,
  Round,
  SealedSecret,
  SecretURL,
} from "../src/api/types";
import {
  createTransitKey,
  SecretUnreadable,
  TransitKeyChanged,
  type MockTransitKey,
} from "./transit.ts";

export interface MockConfig {
  unauthorized: boolean;
  empty: boolean;
  error: boolean;
  slow: boolean;
}

export interface MockServerOptions {
  fixturesDir?: string;
  initialConfig?: Partial<MockConfig>;
  validToken?: string;
  slowDelayMs?: number;
  runDurationMs?: number;
}

interface RawFixtures {
  health: HealthResponse;
  overview: OverviewResponse;
  accountMain: AccountDetailResponse;
  accountBackup: AccountDetailResponse;
  endpoints: EndpointsResponse;
  errorUnauthorized: ApiErrorBody;
  errorBusy: ApiErrorBody;
  notify: NotifySettingsResponse;
  notifyTest: NotifyTestResponse;
  retention: RetentionResponse;
  subscriptionsMain: SubscriptionsResponse;
}

const DEFAULT_FIXTURES_DIR = path.resolve(
  import.meta.dirname,
  "../../docs/fixtures",
);

const MAX_BODY_BYTES = 4096;
const SIGN_IN_DELAY_MS = 800;
const ACCOUNT_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const GUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TENANT_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,253}$/;

/** Mirrors the backend: the first two characters and the domain. */
function maskUsername(username: string): string {
  const at = username.lastIndexOf("@");
  return `${username.slice(0, Math.min(2, at))}***${username.slice(at)}`;
}

/** Problems in the account fields of a POST or PUT body, as the backend reports them. */
function checkAccountFields(body: Record<string, unknown>): ApiErrorBody | null {
  const { username, client_id, tenant } = body;
  if (
    username !== undefined &&
    (typeof username !== "string" || !/^[^@\s]+@[^@\s]+$/.test(username))
  ) {
    return {
      error: "invalid_username",
      message: "Sign-in name must be a work email address, e.g. renew@tenant.onmicrosoft.com",
    };
  }
  if (client_id !== undefined && (typeof client_id !== "string" || !GUID_RE.test(client_id))) {
    return {
      error: "invalid_client_id",
      message: "Application (client) ID must be a GUID",
    };
  }
  if (tenant !== undefined && (typeof tenant !== "string" || (tenant !== "" && !TENANT_RE.test(tenant)))) {
    return {
      error: "invalid_tenant",
      message: "Tenant must be a tenant domain or directory (tenant) ID, or left blank",
    };
  }
  return null;
}

/**
 * The simulated sign-in test. A secret containing "wrong" is rejected and
 * one containing "offline" cannot be checked; any other secret signs in.
 */
function simulatedSignIn(auth: AuthType, secret: string): [number, ApiErrorBody] | null {
  if (secret.includes("wrong")) {
    const code = auth === "password" ? "AADSTS50126" : "AADSTS7000215";
    return [
      422,
      {
        error: "sign_in_failed",
        message:
          auth === "password"
            ? "AADSTS50126: Incorrect username or password"
            : "AADSTS7000215: Incorrect client secret",
        params: { code },
      },
    ];
  }
  if (secret.includes("offline")) {
    return [
      502,
      {
        error: "sign_in_failed",
        message: "Could not complete sign-in test (request timed out)",
        params: { cause: "timeout" },
      },
    ];
  }
  return null;
}

function loadJson<T>(dir: string, filename: string): T {
  const fullPath = path.join(dir, filename);
  return JSON.parse(readFileSync(fullPath, "utf8")) as T;
}

function loadFixtures(dir: string): RawFixtures {
  return {
    health: loadJson<HealthResponse>(dir, "health.json"),
    overview: loadJson<OverviewResponse>(dir, "overview.json"),
    accountMain: loadJson<AccountDetailResponse>(dir, "account-main.json"),
    accountBackup: loadJson<AccountDetailResponse>(dir, "account-backup.json"),
    endpoints: loadJson<EndpointsResponse>(dir, "endpoints.json"),
    errorUnauthorized: loadJson<ApiErrorBody>(dir, "error-unauthorized.json"),
    errorBusy: loadJson<ApiErrorBody>(dir, "error-busy.json"),
    notify: loadJson<NotifySettingsResponse>(dir, "notify.json"),
    notifyTest: loadJson<NotifyTestResponse>(dir, "notify-test.json"),
    retention: loadJson<RetentionResponse>(dir, "retention.json"),
    subscriptionsMain: loadJson<SubscriptionsResponse>(
      dir,
      "subscriptions-main.json",
    ),
  };
}

const NOTIFY_MODES = new Set<NotifyMode>(["inherit", "off", "custom"]);
const NOTIFY_LOCALES = new Set<string>(LOCALES);
const NOTIFY_CHANNELS = new Set<string>(["bark", "telegram"]);
const TELEGRAM_TOKEN_RE = /^[0-9]+:[A-Za-z0-9_-]+$/;
const TELEGRAM_CHAT_RE = /^(-?[0-9]+|@[A-Za-z][A-Za-z0-9_]{3,31})$/;

/** Mirrors the backend hint: host, plus the last 4 characters of long URLs. */
function secretUrl(raw: string, enabled: boolean): SecretURL {
  if (!raw) return { set: false, hint: "", enabled: true };
  const u = new URL(raw);
  const rest = u.pathname + u.search;
  return {
    set: true,
    hint: rest.length <= 8 ? u.host : `${u.host}/…${raw.slice(-4)}`,
    enabled,
  };
}

function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (u.protocol === "http:" || u.protocol === "https:") && u.host !== "";
  } catch {
    return false;
  }
}

/** Applies a NotifyUpdate body to target; returns an error body or null. */
function applyNotifyUpdate(
  target: NotifyTarget,
  body: Record<string, unknown>,
): ApiErrorBody | null {
  const bark = body.bark_url;
  if (typeof bark === "string") {
    const v = bark.trim();
    if (v && !isHttpUrl(v)) {
      return {
        error: "invalid_bark_url",
        message: "Bark URL must be an http or https URL with a host",
      };
    }
    target.bark = secretUrl(v, target.bark.enabled);
  }
  const tg = { ...target.telegram };
  // Token and chat ID are saved together, so `set` tells whether a token is saved.
  let tokenSet = tg.set;
  const token = body.telegram_bot_token;
  if (typeof token === "string") {
    const v = token.trim();
    if (v && !TELEGRAM_TOKEN_RE.test(v)) {
      return {
        error: "invalid_telegram_token",
        message: "Telegram bot token must look like 123456789:ABC-def",
      };
    }
    tokenSet = v !== "";
    tg.token_hint = v.length >= 12 ? `…${v.slice(-4)}` : "";
  }
  const chat = body.telegram_chat_id;
  if (typeof chat === "string") {
    const v = chat.trim();
    if (v && !TELEGRAM_CHAT_RE.test(v)) {
      return {
        error: "invalid_telegram_chat_id",
        message: "Telegram chat ID must be a number or an @username",
      };
    }
    tg.chat_id = v;
  }
  const api = body.telegram_api_url;
  if (typeof api === "string") {
    const v = api.trim().replace(/\/+$/, "");
    if (v && !isHttpUrl(v)) {
      return {
        error: "invalid_telegram_api_url",
        message: "Telegram API address must be an http or https URL with a host",
      };
    }
    tg.api_url = v;
  }
  if (tokenSet !== (tg.chat_id !== "")) {
    return {
      error: "telegram_incomplete",
      message: "Telegram needs both a bot token and a chat ID",
    };
  }
  tg.set = tokenSet;
  if (!tg.set) tg.token_hint = "";
  target.telegram = tg;
  for (const ch of ["bark", "telegram"] as const) {
    const on = body[`${ch}_enabled`];
    if (typeof on === "boolean") target[ch].enabled = on;
    // A channel that is set up again starts switched on.
    if (!target[ch].set) target[ch].enabled = true;
  }
  const events = body.events;
  if (typeof events === "object" && events !== null) {
    const e = events as Record<string, unknown>;
    target.events = {
      paused: e.paused === true,
      resumed: e.resumed === true,
      resume_failed: e.resume_failed === true,
    };
  }
  return null;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function zeroCounters(): Counters {
  return { rounds: 0, requests: 0, ok: 0, rejected: 0, transient: 0 };
}

function envFlag(name: string): boolean {
  const val = process.env[name];
  return val === "1" || val === "true";
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
): void {
  const encoded = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(encoded);
}

async function readJsonBody(
  req: IncomingMessage,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; body: ApiErrorBody }> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      return {
        ok: false,
        status: 400,
        body: {
          error: "body_too_large",
          message: "Request body exceeds the 4 KiB limit",
          params: { limit: MAX_BODY_BYTES },
        },
      };
    }
    chunks.push(buf);
  }

  if (total === 0) {
    return { ok: true, data: {} };
  }

  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {
        ok: false,
        status: 400,
        body: { error: "invalid_json", message: "Request body must be a JSON object" },
      };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      status: 400,
      body: { error: "invalid_json", message: "Invalid JSON request body" },
    };
  }
}

export interface MockController {
  middleware: (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => void;
  getConfig: () => MockConfig;
  setConfig: (patch: Partial<MockConfig>) => MockConfig;
  reset: () => void;
  dispose: () => void;
}

export function createMockController(
  options: MockServerOptions = {},
): MockController {
  const fixturesDir = options.fixturesDir ?? DEFAULT_FIXTURES_DIR;
  const raw = loadFixtures(fixturesDir);
  const validToken = options.validToken ?? process.env.MOCK_TOKEN ?? "dev-token";
  const slowDelayMs = options.slowDelayMs ?? 1200;
  const runDurationMs = options.runDurationMs ?? 3500;

  const config: MockConfig = {
    unauthorized: options.initialConfig?.unauthorized ?? envFlag("MOCK_UNAUTHORIZED"),
    empty: options.initialConfig?.empty ?? envFlag("MOCK_EMPTY"),
    error: options.initialConfig?.error ?? envFlag("MOCK_ERROR"),
    slow: options.initialConfig?.slow ?? envFlag("MOCK_SLOW"),
  };

  let overview!: OverviewResponse;
  let details!: Map<string, AccountDetailResponse>;
  let endpoints!: EndpointsResponse;
  let notify!: NotifySettingsResponse;
  let retention!: RetentionResponse;
  /** Accounts with the subscription lookup on; off by default. */
  const subscriptionsOn = new Set<string>();
  let health!: HealthResponse;
  /** Made on first use and again after reset, like a service restart. */
  let transit: Promise<MockTransitKey> | null = null;
  let baseFixtureNowMs = Date.parse(raw.overview.now);
  let anchorRealMs = Date.now();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  function clearTimers(): void {
    for (const timer of timers) {
      clearTimeout(timer);
    }
    timers.clear();
  }

  function reset(): void {
    clearTimers();
    health = clone(raw.health);
    overview = clone(raw.overview);
    endpoints = clone(raw.endpoints);
    notify = clone(raw.notify);
    retention = clone(raw.retention);
    subscriptionsOn.clear();
    details = new Map<string, AccountDetailResponse>([
      [raw.accountMain.account.name, clone(raw.accountMain)],
      [raw.accountBackup.account.name, clone(raw.accountBackup)],
    ]);
    baseFixtureNowMs = Date.parse(raw.overview.now);
    anchorRealMs = Date.now();
    transit = null;
  }

  function transitKey(): Promise<MockTransitKey> {
    transit ??= createTransitKey();
    return transit;
  }

  /** Opens a sealed secret, or returns the error response to send. */
  async function openSecret(
    sealed: unknown,
    name: string,
  ): Promise<{ secret: string } | { status: number; body: ApiErrorBody }> {
    try {
      if (typeof sealed !== "object" || sealed === null) throw new SecretUnreadable();
      const secret = await (await transitKey()).open(sealed as SealedSecret, name);
      if (!secret.trim()) {
        return {
          status: 400,
          body: { error: "secret_empty", message: "Password or client secret cannot be empty" },
        };
      }
      return { secret };
    } catch (err) {
      if (err instanceof TransitKeyChanged) {
        return {
          status: 409,
          body: {
            error: "transit_key_changed",
            message: "The service restarted and its encryption key changed. Please try again.",
          },
        };
      }
      return {
        status: 400,
        body: {
          error: "secret_unreadable",
          message: "Could not decrypt password or client secret. Refresh the page and try again.",
        },
      };
    }
  }

  reset();

  function mockNowDate(): Date {
    const elapsed = Math.max(0, Date.now() - anchorRealMs);
    return new Date(baseFixtureNowMs + elapsed);
  }

  function formatIsoNoMs(date: Date): string {
    return date.toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  function syncAccountSummary(summary: AccountSummary): void {
    const idx = overview.accounts.findIndex((a) => a.name === summary.name);
    if (idx >= 0) {
      overview.accounts[idx] = clone(summary);
    }
    const detail = details.get(summary.name);
    if (detail) {
      detail.account = clone(summary);
    }
  }

  function completeSimulatedRun(name: string, startedAtIso: string): void {
    const detail = details.get(name);
    if (!detail || detail.account.state !== "running") return;

    const now = mockNowDate();
    const finishedAtIso = formatIsoNoMs(now);
    const nextRunIso = formatIsoNoMs(new Date(now.getTime() + 15 * 60 * 1000));
    const prevId = detail.account.last_round?.id ?? 0;

    const sampleResults = [
      {
        endpoint: 21,
        permission: "Mail.Read",
        method: "GET" as const,
        status: 200,
        outcome: "ok" as const,
        code: "",
        elapsed_ms: 294,
      },
      {
        endpoint: 10,
        permission: "Calendars.Read",
        method: "GET" as const,
        status: 200,
        outcome: "ok" as const,
        code: "",
        elapsed_ms: 412,
      },
      {
        endpoint: 19,
        permission: "Files.ReadWrite.All",
        method: "PUT" as const,
        status: 201,
        outcome: "ok" as const,
        code: "",
        elapsed_ms: 358,
      },
      {
        endpoint: 4,
        permission: "User.Read.All",
        method: "GET" as const,
        status: 200,
        outcome: "ok" as const,
        code: "",
        elapsed_ms: 518,
      },
    ];

    const newRound: Round = {
      id: prevId + 1,
      started_at: startedAtIso,
      finished_at: finishedAtIso,
      requests: sampleResults.length,
      ok: sampleResults.length,
      rejected: 0,
      transient: 0,
      token_error: null,
      results: sampleResults,
    };

    const { results: _omit, ...roundSummary } = newRound;
    void _omit;

    detail.last_round = newRound;
    detail.recent_rounds = [roundSummary, ...detail.recent_rounds].slice(0, 50);

    for (const r of sampleResults) {
      const existing = detail.endpoint_stats.find(
        (s) => s.endpoint === r.endpoint,
      );
      if (existing) {
        const nextCalls = existing.calls + 1;
        existing.avg_ms = Math.round(
          (existing.avg_ms * existing.calls + r.elapsed_ms) / nextCalls,
        );
        existing.calls = nextCalls;
        existing.ok += 1;
        existing.last_status = r.status;
        existing.last_code = r.code;
        existing.last_at = finishedAtIso;
      } else {
        detail.endpoint_stats.push({
          endpoint: r.endpoint,
          permission: r.permission,
          method: r.method,
          calls: 1,
          ok: 1,
          rejected: 0,
          transient: 0,
          avg_ms: r.elapsed_ms,
          last_status: r.status,
          last_code: r.code,
          last_at: finishedAtIso,
        });
      }
    }
    detail.endpoint_stats.sort((a, b) => a.endpoint - b.endpoint);

    detail.account.state = "idle";
    detail.account.next_run_at = nextRunIso;
    detail.account.last_round = clone(roundSummary);
    detail.account.today.rounds += 1;
    detail.account.today.requests += sampleResults.length;
    detail.account.today.ok += sampleResults.length;

    overview.today.rounds += 1;
    overview.today.requests += sampleResults.length;
    overview.today.ok += sampleResults.length;

    syncAccountSummary(detail.account);
  }

  function isAuthorized(req: IncomingMessage): boolean {
    if (!config.unauthorized) return true;
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) return false;
    return header.slice("Bearer ".length) === validToken;
  }

  async function handleRequest(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ): Promise<void> {
    const rawUrl = req.url ?? "/";
    const parsedUrl = new URL(rawUrl, "http://127.0.0.1");
    const pathname = parsedUrl.pathname;
    const method = (req.method ?? "GET").toUpperCase();

    // Control endpoints for dev mock toolbar & scripts
    if (pathname === "/__mock/config") {
      if (method === "GET") {
        sendJson(res, 200, { ...config, validToken });
        return;
      }
      if (method === "POST") {
        const bodyRes = await readJsonBody(req);
        if (!bodyRes.ok) {
          sendJson(res, bodyRes.status, bodyRes.body);
          return;
        }
        const patch = bodyRes.data;
        if (typeof patch.unauthorized === "boolean") {
          config.unauthorized = patch.unauthorized;
        }
        if (typeof patch.empty === "boolean") {
          config.empty = patch.empty;
        }
        if (typeof patch.error === "boolean") {
          config.error = patch.error;
        }
        if (typeof patch.slow === "boolean") {
          config.slow = patch.slow;
        }
        sendJson(res, 200, { ...config, validToken });
        return;
      }
    }

    if (pathname === "/__mock/reset" && method === "POST") {
      reset();
      sendJson(res, 200, { ok: true, config: { ...config, validToken } });
      return;
    }

    // Match `/api/...` (also tolerate prefixed paths like `/prefix/api/...` if proxied)
    const apiIdx = pathname.indexOf("/api/");
    if (apiIdx === -1) {
      next();
      return;
    }

    const apiPath = pathname.slice(apiIdx);

    if (config.slow) {
      await new Promise((resolve) => setTimeout(resolve, slowDelayMs));
    }

    if (apiPath === "/api/health" && method === "GET") {
      sendJson(res, 200, {
        ...health,
        auth_required: health.auth_required || config.unauthorized,
      });
      return;
    }

    if (!isAuthorized(req)) {
      sendJson(
        res,
        401,
        req.headers.authorization
          ? ({ error: "invalid_token", message: "Incorrect admin token" } satisfies ApiErrorBody)
          : raw.errorUnauthorized,
      );
      return;
    }

    if (config.error) {
      sendJson(res, 500, {
        error: "internal",
        message: "Simulated internal server error",
      } satisfies ApiErrorBody);
      return;
    }

    if (apiPath === "/api/overview" && method === "GET") {
      const nowIso = formatIsoNoMs(mockNowDate());
      if (config.empty) {
        sendJson(res, 200, {
          ...overview,
          now: nowIso,
          today: zeroCounters(),
          yesterday: zeroCounters(),
          accounts: [],
        } satisfies OverviewResponse);
        return;
      }
      sendJson(res, 200, {
        ...overview,
        now: nowIso,
      } satisfies OverviewResponse);
      return;
    }

    if (apiPath === "/api/transit-key" && method === "GET") {
      sendJson(res, 200, (await transitKey()).response);
      return;
    }

    if (apiPath === "/api/accounts" && method === "POST") {
      const bodyRes = await readJsonBody(req);
      if (!bodyRes.ok) {
        sendJson(res, bodyRes.status, bodyRes.body);
        return;
      }
      const body = bodyRes.data;
      const name = typeof body.name === "string" ? body.name : "";
      const auth = body.auth as AuthType;
      let errBody: ApiErrorBody | null = null;
      if (!ACCOUNT_NAME_RE.test(name)) {
        errBody = {
          error: "invalid_account_name",
          message: "Account name may use only lowercase letters, digits, - and _, starting with a letter or digit (max 32 characters)",
        };
      } else if (details.has(name)) {
        errBody = {
          error: "account_exists",
          message: "An account with this name already exists",
        };
      } else if (auth !== "password" && auth !== "client_secret") {
        errBody = {
          error: "invalid_auth",
          message: "Sign-in mode must be password or client_secret",
        };
      } else if (body.username === undefined) {
        errBody = {
          error: "invalid_username",
          message: "Sign-in name must be a work email address, e.g. renew@tenant.onmicrosoft.com",
        };
      } else if (body.client_id === undefined) {
        errBody = {
          error: "invalid_client_id",
          message: "Application (client) ID must be a GUID",
        };
      } else {
        errBody = checkAccountFields(body);
      }
      if (errBody) {
        sendJson(res, 400, errBody);
        return;
      }
      const opened = await openSecret(body.secret, name);
      if (!("secret" in opened)) {
        sendJson(res, opened.status, opened.body);
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, SIGN_IN_DELAY_MS));
      const failure = simulatedSignIn(auth, opened.secret);
      if (failure) {
        sendJson(res, failure[0], failure[1]);
        return;
      }
      const account: AccountSummary = {
        name,
        username: maskUsername(body.username as string),
        auth,
        state: "idle",
        next_run_at: formatIsoNoMs(new Date(mockNowDate().getTime() + 8 * 1000)),
        last_round: null,
        pause: null,
        today: zeroCounters(),
      };
      details.set(name, { account, last_round: null, recent_rounds: [], endpoint_stats: [] });
      overview.accounts.push(clone(account));
      notify.accounts.push({
        name,
        mode: "inherit",
        target: {
          bark: { set: false, hint: "", enabled: true },
          telegram: { set: false, token_hint: "", chat_id: "", api_url: "", enabled: true },
          events: { paused: true, resumed: true, resume_failed: true },
        },
      });
      sendJson(res, 201, account);
      return;
    }

    if (apiPath === "/api/endpoints" && method === "GET") {
      sendJson(res, 200, endpoints);
      return;
    }

    if (apiPath === "/api/notify" && (method === "GET" || method === "PUT")) {
      if (method === "PUT") {
        const bodyRes = await readJsonBody(req);
        if (!bodyRes.ok) {
          sendJson(res, bodyRes.status, bodyRes.body);
          return;
        }
        const next = clone(notify);
        if (bodyRes.data.locale !== undefined && bodyRes.data.locale !== null) {
          if (typeof bodyRes.data.locale !== "string" || !NOTIFY_LOCALES.has(bodyRes.data.locale)) {
            sendJson(res, 400, {
              error: "invalid_notify_locale",
              message: "Unsupported notification language",
            } satisfies ApiErrorBody);
            return;
          }
          next.locale = bodyRes.data.locale as Locale;
        }
        const errBody = applyNotifyUpdate(next.global, bodyRes.data);
        if (errBody) {
          sendJson(res, 400, errBody);
          return;
        }
        notify = { ...next, source: "saved" };
      }
      sendJson(res, 200, notify);
      return;
    }

    if (apiPath === "/api/retention" && (method === "GET" || method === "PUT")) {
      if (method === "PUT") {
        const bodyRes = await readJsonBody(req);
        if (!bodyRes.ok) {
          sendJson(res, bodyRes.status, bodyRes.body);
          return;
        }
        const { rounds, days } = bodyRes.data;
        if ((rounds ?? null) === null && (days ?? null) === null) {
          sendJson(res, 400, { error: "no_changes", message: "No fields to update" } satisfies ApiErrorBody);
          return;
        }
        const next = { ...retention };
        for (const [field, value, code, label] of [
          ["rounds", rounds, "invalid_retention_rounds", "Rounds kept per account"],
          ["days", days, "invalid_retention_days", "Days of daily counters"],
        ] as const) {
          if (value === undefined || value === null) continue;
          if (typeof value !== "number" || !Number.isInteger(value)) {
            sendJson(res, 400, { error: "invalid_json", message: "Invalid JSON request body" } satisfies ApiErrorBody);
            return;
          }
          const min = retention.min[field];
          const max = retention.max[field];
          if (value < min || value > max) {
            sendJson(res, 400, {
              error: code,
              message: `${label} must be between ${min} and ${max}`,
              params: { min, max },
            } satisfies ApiErrorBody);
            return;
          }
          next[field] = value;
        }
        retention = next;
      }
      sendJson(res, 200, retention);
      return;
    }

    if (apiPath === "/api/notify/test" && method === "POST") {
      const bodyRes = await readJsonBody(req);
      if (!bodyRes.ok) {
        sendJson(res, bodyRes.status, bodyRes.body);
        return;
      }
      // Unsaved edits in the body apply to this test only, as in the backend.
      const data = bodyRes.data;
      const name = typeof data.account === "string" ? data.account : "";
      const channel = typeof data.channel === "string" ? data.channel : "";
      if (channel && !NOTIFY_CHANNELS.has(channel)) {
        sendJson(res, 400, {
          error: "invalid_notify_channel",
          message: "Channel must be bark or telegram",
        } satisfies ApiErrorBody);
        return;
      }
      let target = clone(notify.global);
      let edit = true;
      if (name) {
        const acc = notify.accounts.find((a) => a.name === name);
        if (!acc) {
          sendJson(res, 404, {
            error: "account_not_found",
            message: "Account not found",
          } satisfies ApiErrorBody);
          return;
        }
        if (acc.mode === "off") {
          sendJson(res, 400, {
            error: "notify_disabled",
            message: "Notifications are turned off for this account",
          } satisfies ApiErrorBody);
          return;
        }
        if (acc.mode === "custom") target = clone(acc.target);
        else edit = false;
      }
      if (edit) {
        const errBody = applyNotifyUpdate(target, data);
        if (errBody) {
          sendJson(res, 400, errBody);
          return;
        }
      }
      // One named channel is tested even when switched off; otherwise every channel that is on.
      const results = raw.notifyTest.results.filter((r) =>
        channel
          ? r.channel === channel && target[r.channel].set
          : target[r.channel].set && target[r.channel].enabled,
      );
      if (results.length === 0) {
        sendJson(res, 400, {
          error: "notify_no_channel",
          message: "No notification channel is configured",
        } satisfies ApiErrorBody);
        return;
      }
      sendJson(res, 200, { results } satisfies NotifyTestResponse);
      return;
    }

    const notifyMatch = /^\/api\/accounts\/([^/]+)\/notify$/.exec(apiPath);
    if (notifyMatch && method === "PUT") {
      const name = decodeURIComponent(notifyMatch[1]);
      const bodyRes = await readJsonBody(req);
      if (!bodyRes.ok) {
        sendJson(res, bodyRes.status, bodyRes.body);
        return;
      }
      const next = clone(notify);
      const acc = next.accounts.find((a) => a.name === name);
      if (!acc) {
        sendJson(res, 404, {
          error: "account_not_found",
          message: "Account not found",
        } satisfies ApiErrorBody);
        return;
      }
      const mode = bodyRes.data.mode as NotifyMode;
      if (!NOTIFY_MODES.has(mode)) {
        sendJson(res, 400, {
          error: "invalid_notify_mode",
          message: "Notification mode must be inherit, off, or custom",
        } satisfies ApiErrorBody);
        return;
      }
      acc.mode = mode;
      const errBody = applyNotifyUpdate(acc.target, bodyRes.data);
      if (errBody) {
        sendJson(res, 400, errBody);
        return;
      }
      notify = { ...next, source: "saved" };
      sendJson(res, 200, notify);
      return;
    }

    const subsMatch = /^\/api\/accounts\/([^/]+)\/subscriptions$/.exec(apiPath);
    if (subsMatch && (method === "GET" || method === "PUT")) {
      const name = decodeURIComponent(subsMatch[1]);
      const detail = details.get(name);
      if (!detail) {
        sendJson(res, 404, {
          error: "account_not_found",
          message: "Account not found",
        } satisfies ApiErrorBody);
        return;
      }
      if (method === "PUT") {
        const bodyRes = await readJsonBody(req);
        if (!bodyRes.ok) {
          sendJson(res, bodyRes.status, bodyRes.body);
          return;
        }
        if (typeof bodyRes.data.enabled !== "boolean") {
          sendJson(res, 400, {
            error: "invalid_enabled",
            message: '"enabled" must be true or false',
          } satisfies ApiErrorBody);
          return;
        }
        if (bodyRes.data.enabled) subscriptionsOn.add(name);
        else subscriptionsOn.delete(name);
      }
      if (!subscriptionsOn.has(name)) {
        sendJson(res, 200, {
          enabled: false,
          checked_at: null,
          subscriptions: [],
          error: null,
        } satisfies SubscriptionsResponse);
        return;
      }
      // An account paused by a sign-in error cannot read Graph either.
      const pause = detail.account.pause;
      const signInFailed = pause !== null && pause.code.startsWith("AADSTS");
      sendJson(res, 200, {
        enabled: true,
        checked_at: formatIsoNoMs(mockNowDate()),
        subscriptions: signInFailed ? [] : clone(raw.subscriptionsMain.subscriptions),
        error: signInFailed ? { code: pause.code, reason: pause.reason } : null,
      } satisfies SubscriptionsResponse);
      return;
    }

    const accountMatch = /^\/api\/accounts\/([^/]+)(?:\/(pause|resume|run))?$/.exec(
      apiPath,
    );
    if (accountMatch) {
      const accountName = decodeURIComponent(accountMatch[1]);
      const action = accountMatch[2];
      const detail = details.get(accountName);

      if (!detail || (config.empty && !action)) {
        sendJson(res, 404, {
          error: "account_not_found",
          message: "Account not found",
        } satisfies ApiErrorBody);
        return;
      }

      if (!action && method === "GET") {
        sendJson(res, 200, detail);
        return;
      }

      if (!action && method === "PUT") {
        const bodyRes = await readJsonBody(req);
        if (!bodyRes.ok) {
          sendJson(res, bodyRes.status, bodyRes.body);
          return;
        }
        const body = bodyRes.data;
        const fields = ["username", "client_id", "tenant", "secret"].filter(
          (k) => body[k] !== undefined && body[k] !== null,
        );
        const errBody: ApiErrorBody | null =
          fields.length === 0
            ? { error: "no_changes", message: "No fields to update" }
            : checkAccountFields(body);
        if (errBody) {
          sendJson(res, 400, errBody);
          return;
        }
        if (body.secret !== undefined && body.secret !== null) {
          const opened = await openSecret(body.secret, accountName);
          if (!("secret" in opened)) {
            sendJson(res, opened.status, opened.body);
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, SIGN_IN_DELAY_MS));
          const failure = simulatedSignIn(detail.account.auth, opened.secret);
          if (failure) {
            sendJson(res, failure[0], failure[1]);
            return;
          }
        }
        if (typeof body.username === "string") {
          detail.account.username = maskUsername(body.username);
        }
        // A manual pause stays; anything else runs again within seconds.
        if (detail.account.pause?.code !== "manual") {
          detail.account.state = "idle";
          detail.account.pause = null;
          detail.account.next_run_at = formatIsoNoMs(
            new Date(mockNowDate().getTime() + 3 * 1000),
          );
        }
        syncAccountSummary(detail.account);
        sendJson(res, 200, detail.account);
        return;
      }

      if (!action && method === "DELETE") {
        details.delete(accountName);
        overview.accounts = overview.accounts.filter((a) => a.name !== accountName);
        notify.accounts = notify.accounts.filter((a) => a.name !== accountName);
        subscriptionsOn.delete(accountName);
        res.statusCode = 204;
        res.end();
        return;
      }

      if (action === "pause" && method === "POST") {
        const bodyRes = await readJsonBody(req);
        if (!bodyRes.ok) {
          sendJson(res, bodyRes.status, bodyRes.body);
          return;
        }
        if (detail.account.state !== "paused") {
          const reasonRaw =
            typeof bodyRes.data.reason === "string"
              ? bodyRes.data.reason.trim()
              : "";
          detail.account.state = "paused";
          detail.account.next_run_at = null;
          detail.account.pause = {
            code: "manual",
            reason: reasonRaw,
            since: formatIsoNoMs(mockNowDate()),
            auto_resume_at: null,
          };
          syncAccountSummary(detail.account);
        }
        sendJson(res, 200, detail.account);
        return;
      }

      if (action === "resume" && method === "POST") {
        const nextRunIso = formatIsoNoMs(
          new Date(mockNowDate().getTime() + 8 * 1000),
        );
        detail.account.state = "idle";
        detail.account.pause = null;
        detail.account.next_run_at = nextRunIso;
        syncAccountSummary(detail.account);
        sendJson(res, 200, detail.account);
        return;
      }

      if (action === "run" && method === "POST") {
        if (detail.account.state === "running") {
          sendJson(res, 409, raw.errorBusy);
          return;
        }
        if (detail.account.state === "paused") {
          sendJson(res, 409, {
            error: "paused",
            message: "Account is paused",
          } satisfies ApiErrorBody);
          return;
        }
        const startedAtIso = formatIsoNoMs(mockNowDate());
        detail.account.state = "running";
        detail.account.next_run_at = null;
        syncAccountSummary(detail.account);

        const timer = setTimeout(() => {
          timers.delete(timer);
          completeSimulatedRun(accountName, startedAtIso);
        }, runDurationMs);
        timers.add(timer);

        sendJson(res, 202, detail.account);
        return;
      }
    }

    sendJson(res, 404, {
      error: "not_found",
      message: "API route not found",
    } satisfies ApiErrorBody);
  }

  return {
    middleware(req, res, next) {
      void handleRequest(req, res, next).catch((err: unknown) => {
        console.error("[mock-api]", err);
        if (!res.headersSent) {
          sendJson(res, 500, {
            error: "internal",
            message: "Mock server error",
          } satisfies ApiErrorBody);
        }
      });
    },
    getConfig() {
      return { ...config };
    },
    setConfig(patch) {
      Object.assign(config, patch);
      return { ...config };
    },
    reset,
    dispose: clearTimers,
  };
}
