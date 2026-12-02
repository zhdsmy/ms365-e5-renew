import { LOCALES, type Locale } from "../i18n/locales";
import type {
  AccountDetailResponse,
  AccountNotify,
  AccountState,
  AccountSummary,
  ApiErrorBody,
  ApiErrorCode,
  AuthType,
  ChannelResult,
  Counters,
  CatalogSource,
  EndpointCounts,
  EndpointPermissions,
  EndpointsResponse,
  EndpointStat,
  ErrorParams,
  HealthResponse,
  HttpMethod,
  NotifyChannel,
  NotifyEvents,
  NotifyMode,
  NotifySettingsResponse,
  NotifySource,
  NotifyTarget,
  NotifyTestResponse,
  Outcome,
  OverviewResponse,
  Pause,
  QueryError,
  Result,
  Retention,
  RetentionResponse,
  Round,
  RoundSummary,
  SecretURL,
  TelegramChannel,
  Subscription,
  SubscriptionsResponse,
  TokenError,
  TransitKey,
} from "./types";

const RFC3339_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const API_ERROR_CODES = new Set<ApiErrorCode>([
  "unauthorized",
  "invalid_token",
  "not_found",
  "account_not_found",
  "busy",
  "paused",
  "bad_request",
  "invalid_json",
  "trailing_json",
  "body_too_large",
  "body_read_failed",
  "invalid_enabled",
  "invalid_account_name",
  "account_exists",
  "invalid_auth",
  "invalid_username",
  "invalid_client_id",
  "invalid_tenant",
  "secret_required",
  "secret_empty",
  "secret_too_long",
  "secret_unreadable",
  "no_changes",
  "invalid_notify_mode",
  "invalid_notify_locale",
  "invalid_notify_channel",
  "invalid_bark_url",
  "invalid_telegram_token",
  "invalid_telegram_chat_id",
  "invalid_telegram_api_url",
  "telegram_incomplete",
  "notify_disabled",
  "notify_no_channel",
  "invalid_retention_rounds",
  "invalid_retention_days",
  "method_not_allowed",
  "sign_in_failed",
  "transit_key_changed",
  "internal",
]);

const HTTP_METHODS = new Set<HttpMethod>(["GET", "PUT"]);
const CATALOG_SOURCES = new Set<CatalogSource>(["private", "example"]);
const OUTCOMES = new Set<Outcome>(["ok", "rejected", "transient"]);
const AUTH_TYPES = new Set<AuthType>(["password", "client_secret"]);
const ACCOUNT_STATES = new Set<AccountState>(["idle", "running", "paused"]);
const NOTIFY_MODES = new Set<NotifyMode>(["inherit", "off", "custom"]);
const NOTIFY_SOURCES = new Set<NotifySource>(["config", "saved"]);
const NOTIFY_CHANNELS = new Set<NotifyChannel>(["bark", "telegram"]);
const NOTIFY_LOCALES = new Set<Locale>(LOCALES);

function fail(path: string, message: string): never {
  throw new Error(`Contract validation failed at ${path}: ${message}`);
}

function asObject(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "expected plain object");
  }
  return value as Record<string, unknown>;
}

function assertExactKeys(
  obj: Record<string, unknown>,
  expected: readonly string[],
  path: string,
): void {
  const actual = Object.keys(obj);
  const expectedSet = new Set(expected);
  for (const key of actual) {
    if (!expectedSet.has(key)) {
      fail(`${path}.${key}`, "unexpected unknown field");
    }
  }
  for (const key of expected) {
    if (!(key in obj)) {
      fail(`${path}.${key}`, "missing required field");
    }
  }
}

function asString(value: unknown, path: string): string {
  if (typeof value !== "string") fail(path, "expected string");
  return value;
}

function asBoolean(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "expected boolean");
  return value;
}

function asInt(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    fail(path, "expected integer");
  }
  return value;
}

function asRfc3339(value: unknown, path: string): string {
  const s = asString(value, path);
  if (!RFC3339_RE.test(s) || Number.isNaN(Date.parse(s))) {
    fail(path, `expected RFC 3339 timestamp, got ${JSON.stringify(s)}`);
  }
  return s;
}

function asNullableRfc3339(value: unknown, path: string): string | null {
  if (value === null) return null;
  return asRfc3339(value, path);
}

function asEnum<T extends string>(
  value: unknown,
  allowed: Set<T>,
  path: string,
): T {
  const s = asString(value, path) as T;
  if (!allowed.has(s)) {
    fail(path, `unexpected enum value ${JSON.stringify(s)}`);
  }
  return s;
}

function asArray<T>(
  value: unknown,
  itemValidator: (item: unknown, path: string) => T,
  path: string,
): T[] {
  if (!Array.isArray(value)) fail(path, "expected array");
  return value.map((item, idx) => itemValidator(item, `${path}[${idx}]`));
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[],
  path: string,
): void {
  const allowedSet = new Set([...required, ...optional]);
  for (const key of Object.keys(obj)) {
    if (!allowedSet.has(key)) {
      fail(`${path}.${key}`, "unexpected unknown field");
    }
  }
  for (const key of required) {
    if (!(key in obj)) {
      fail(`${path}.${key}`, "missing required field");
    }
  }
}

function asOptionalParams(
  value: unknown,
  path: string,
): ErrorParams | undefined {
  if (value === undefined) return undefined;
  const obj = asObject(value, path);
  const out: ErrorParams = {};
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v !== "string" && typeof v !== "number") {
      fail(`${path}.${k}`, "expected string or number");
    }
    out[k] = v;
  }
  return out;
}

export function validateApiErrorBody(
  value: unknown,
  path = "$",
): ApiErrorBody {
  const obj = asObject(value, path);
  assertAllowedKeys(obj, ["error", "message"], ["params"], path);
  const out: ApiErrorBody = {
    error: asEnum(obj.error, API_ERROR_CODES, `${path}.error`),
    message: asString(obj.message, `${path}.message`),
  };
  if ("params" in obj) {
    out.params = asOptionalParams(obj.params, `${path}.params`);
  }
  return out;
}

export function validateHealthResponse(
  value: unknown,
  path = "$",
): HealthResponse {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["ok", "version", "commit", "auth_required"], path);
  if (obj.ok !== true) fail(`${path}.ok`, "expected literal true");
  return {
    ok: true,
    version: asString(obj.version, `${path}.version`),
    commit: asString(obj.commit, `${path}.commit`),
    auth_required: asBoolean(obj.auth_required, `${path}.auth_required`),
  };
}

export function validateCounters(value: unknown, path = "$"): Counters {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    ["rounds", "requests", "ok", "rejected", "transient"],
    path,
  );
  return {
    rounds: asInt(obj.rounds, `${path}.rounds`),
    requests: asInt(obj.requests, `${path}.requests`),
    ok: asInt(obj.ok, `${path}.ok`),
    rejected: asInt(obj.rejected, `${path}.rejected`),
    transient: asInt(obj.transient, `${path}.transient`),
  };
}

export function validateTokenError(value: unknown, path = "$"): TokenError {
  const obj = asObject(value, path);
  assertAllowedKeys(obj, ["code", "reason"], ["params"], path);
  const out: TokenError = {
    code: asString(obj.code, `${path}.code`),
    reason: asString(obj.reason, `${path}.reason`),
  };
  if ("params" in obj) {
    out.params = asOptionalParams(obj.params, `${path}.params`);
  }
  return out;
}

export function validatePause(value: unknown, path = "$"): Pause {
  const obj = asObject(value, path);
  assertAllowedKeys(
    obj,
    ["code", "reason", "since", "auto_resume_at"],
    ["params"],
    path,
  );
  const out: Pause = {
    code: asString(obj.code, `${path}.code`),
    reason: asString(obj.reason, `${path}.reason`),
    since: asRfc3339(obj.since, `${path}.since`),
    auto_resume_at: asNullableRfc3339(
      obj.auto_resume_at,
      `${path}.auto_resume_at`,
    ),
  };
  if ("params" in obj) {
    out.params = asOptionalParams(obj.params, `${path}.params`);
  }
  return out;
}

export function validateRoundSummary(
  value: unknown,
  path = "$",
): RoundSummary {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    [
      "id",
      "started_at",
      "finished_at",
      "requests",
      "ok",
      "rejected",
      "transient",
      "token_error",
    ],
    path,
  );
  return {
    id: asInt(obj.id, `${path}.id`),
    started_at: asRfc3339(obj.started_at, `${path}.started_at`),
    finished_at: asRfc3339(obj.finished_at, `${path}.finished_at`),
    requests: asInt(obj.requests, `${path}.requests`),
    ok: asInt(obj.ok, `${path}.ok`),
    rejected: asInt(obj.rejected, `${path}.rejected`),
    transient: asInt(obj.transient, `${path}.transient`),
    token_error:
      obj.token_error === null
        ? null
        : validateTokenError(obj.token_error, `${path}.token_error`),
  };
}

export function validateResult(value: unknown, path = "$"): Result {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    [
      "endpoint",
      "permission",
      "method",
      "status",
      "outcome",
      "code",
      "elapsed_ms",
    ],
    path,
  );
  return {
    endpoint: asInt(obj.endpoint, `${path}.endpoint`),
    permission: asString(obj.permission, `${path}.permission`),
    method: asEnum(obj.method, HTTP_METHODS, `${path}.method`),
    status: asInt(obj.status, `${path}.status`),
    outcome: asEnum(obj.outcome, OUTCOMES, `${path}.outcome`),
    code: asString(obj.code, `${path}.code`),
    elapsed_ms: asInt(obj.elapsed_ms, `${path}.elapsed_ms`),
  };
}

export function validateRound(value: unknown, path = "$"): Round {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    [
      "id",
      "started_at",
      "finished_at",
      "requests",
      "ok",
      "rejected",
      "transient",
      "token_error",
      "results",
    ],
    path,
  );
  return {
    id: asInt(obj.id, `${path}.id`),
    started_at: asRfc3339(obj.started_at, `${path}.started_at`),
    finished_at: asRfc3339(obj.finished_at, `${path}.finished_at`),
    requests: asInt(obj.requests, `${path}.requests`),
    ok: asInt(obj.ok, `${path}.ok`),
    rejected: asInt(obj.rejected, `${path}.rejected`),
    transient: asInt(obj.transient, `${path}.transient`),
    token_error:
      obj.token_error === null
        ? null
        : validateTokenError(obj.token_error, `${path}.token_error`),
    results: asArray(obj.results, validateResult, `${path}.results`),
  };
}

export function validateAccountSummary(
  value: unknown,
  path = "$",
): AccountSummary {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    [
      "name",
      "username",
      "auth",
      "state",
      "next_run_at",
      "last_round",
      "pause",
      "today",
    ],
    path,
  );
  const state = asEnum(obj.state, ACCOUNT_STATES, `${path}.state`);
  const pause =
    obj.pause === null ? null : validatePause(obj.pause, `${path}.pause`);
  const nextRunAt = asNullableRfc3339(obj.next_run_at, `${path}.next_run_at`);

  if (state === "paused" && pause === null) {
    fail(`${path}.pause`, 'must be non-null when state is "paused"');
  }
  if (state !== "paused" && pause !== null) {
    fail(`${path}.pause`, 'must be null when state is not "paused"');
  }
  if ((state === "running" || state === "paused") && nextRunAt !== null) {
    fail(`${path}.next_run_at`, "must be null while running or paused");
  }

  return {
    name: asString(obj.name, `${path}.name`),
    username: asString(obj.username, `${path}.username`),
    auth: asEnum(obj.auth, AUTH_TYPES, `${path}.auth`),
    state,
    next_run_at: nextRunAt,
    last_round:
      obj.last_round === null
        ? null
        : validateRoundSummary(obj.last_round, `${path}.last_round`),
    pause,
    today: validateCounters(obj.today, `${path}.today`),
  };
}

export function validateEndpointStat(
  value: unknown,
  path = "$",
): EndpointStat {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    [
      "endpoint",
      "permission",
      "method",
      "calls",
      "ok",
      "rejected",
      "transient",
      "avg_ms",
      "last_status",
      "last_code",
      "last_at",
    ],
    path,
  );
  return {
    endpoint: asInt(obj.endpoint, `${path}.endpoint`),
    permission: asString(obj.permission, `${path}.permission`),
    method: asEnum(obj.method, HTTP_METHODS, `${path}.method`),
    calls: asInt(obj.calls, `${path}.calls`),
    ok: asInt(obj.ok, `${path}.ok`),
    rejected: asInt(obj.rejected, `${path}.rejected`),
    transient: asInt(obj.transient, `${path}.transient`),
    avg_ms: asInt(obj.avg_ms, `${path}.avg_ms`),
    last_status: asInt(obj.last_status, `${path}.last_status`),
    last_code: asString(obj.last_code, `${path}.last_code`),
    last_at: asNullableRfc3339(obj.last_at, `${path}.last_at`),
  };
}

export function validateOverviewResponse(
  value: unknown,
  path = "$",
): OverviewResponse {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    [
      "version",
      "commit",
      "started_at",
      "now",
      "timezone",
      "today",
      "yesterday",
      "accounts",
    ],
    path,
  );
  return {
    version: asString(obj.version, `${path}.version`),
    commit: asString(obj.commit, `${path}.commit`),
    started_at: asRfc3339(obj.started_at, `${path}.started_at`),
    now: asRfc3339(obj.now, `${path}.now`),
    timezone: asString(obj.timezone, `${path}.timezone`),
    today: validateCounters(obj.today, `${path}.today`),
    yesterday: validateCounters(obj.yesterday, `${path}.yesterday`),
    accounts: asArray(obj.accounts, validateAccountSummary, `${path}.accounts`),
  };
}

export function validateAccountDetailResponse(
  value: unknown,
  path = "$",
): AccountDetailResponse {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    ["account", "last_round", "recent_rounds", "endpoint_stats"],
    path,
  );
  return {
    account: validateAccountSummary(obj.account, `${path}.account`),
    last_round:
      obj.last_round === null
        ? null
        : validateRound(obj.last_round, `${path}.last_round`),
    recent_rounds: asArray(
      obj.recent_rounds,
      validateRoundSummary,
      `${path}.recent_rounds`,
    ),
    endpoint_stats: asArray(
      obj.endpoint_stats,
      validateEndpointStat,
      `${path}.endpoint_stats`,
    ),
  };
}

export function validateEndpointsResponse(
  value: unknown,
  path = "$",
): EndpointsResponse {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["source", "counts", "permissions"], path);
  return {
    source: asEnum(obj.source, CATALOG_SOURCES, `${path}.source`),
    counts: validateEndpointCounts(obj.counts, `${path}.counts`),
    permissions: validateEndpointPermissions(
      obj.permissions,
      `${path}.permissions`,
    ),
  };
}

export function validateEndpointCounts(
  value: unknown,
  path = "$",
): EndpointCounts {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["password", "client_secret"], path);
  return {
    password: asInt(obj.password, `${path}.password`),
    client_secret: asInt(obj.client_secret, `${path}.client_secret`),
  };
}

export function validateEndpointPermissions(
  value: unknown,
  path = "$",
): EndpointPermissions {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["password", "client_secret"], path);
  return {
    password: asArray(obj.password, asString, `${path}.password`),
    client_secret: asArray(
      obj.client_secret,
      asString,
      `${path}.client_secret`,
    ),
  };
}

export function validateSecretURL(value: unknown, path = "$"): SecretURL {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["set", "hint", "enabled"], path);
  return {
    set: asBoolean(obj.set, `${path}.set`),
    hint: asString(obj.hint, `${path}.hint`),
    enabled: asBoolean(obj.enabled, `${path}.enabled`),
  };
}

export function validateNotifyEvents(value: unknown, path = "$"): NotifyEvents {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["paused", "resumed", "resume_failed"], path);
  return {
    paused: asBoolean(obj.paused, `${path}.paused`),
    resumed: asBoolean(obj.resumed, `${path}.resumed`),
    resume_failed: asBoolean(obj.resume_failed, `${path}.resume_failed`),
  };
}

export function validateTelegramChannel(value: unknown, path = "$"): TelegramChannel {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["set", "token_hint", "chat_id", "api_url", "enabled"], path);
  return {
    set: asBoolean(obj.set, `${path}.set`),
    token_hint: asString(obj.token_hint, `${path}.token_hint`),
    chat_id: asString(obj.chat_id, `${path}.chat_id`),
    api_url: asString(obj.api_url, `${path}.api_url`),
    enabled: asBoolean(obj.enabled, `${path}.enabled`),
  };
}

export function validateNotifyTarget(value: unknown, path = "$"): NotifyTarget {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["bark", "telegram", "events"], path);
  return {
    bark: validateSecretURL(obj.bark, `${path}.bark`),
    telegram: validateTelegramChannel(obj.telegram, `${path}.telegram`),
    events: validateNotifyEvents(obj.events, `${path}.events`),
  };
}

export function validateAccountNotify(value: unknown, path = "$"): AccountNotify {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["name", "mode", "target"], path);
  return {
    name: asString(obj.name, `${path}.name`),
    mode: asEnum(obj.mode, NOTIFY_MODES, `${path}.mode`),
    target: validateNotifyTarget(obj.target, `${path}.target`),
  };
}

export function validateNotifySettingsResponse(
  value: unknown,
  path = "$",
): NotifySettingsResponse {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["source", "locale", "global", "accounts"], path);
  return {
    source: asEnum(obj.source, NOTIFY_SOURCES, `${path}.source`),
    locale: asEnum(obj.locale, NOTIFY_LOCALES, `${path}.locale`),
    global: validateNotifyTarget(obj.global, `${path}.global`),
    accounts: asArray(obj.accounts, validateAccountNotify, `${path}.accounts`),
  };
}

export function validateChannelResult(value: unknown, path = "$"): ChannelResult {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["channel", "ok", "status", "error", "detail"], path);
  return {
    channel: asEnum(obj.channel, NOTIFY_CHANNELS, `${path}.channel`),
    ok: asBoolean(obj.ok, `${path}.ok`),
    status: asInt(obj.status, `${path}.status`),
    error: asString(obj.error, `${path}.error`),
    detail: asString(obj.detail, `${path}.detail`),
  };
}

export function validateNotifyTestResponse(
  value: unknown,
  path = "$",
): NotifyTestResponse {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["results"], path);
  return {
    results: asArray(obj.results, validateChannelResult, `${path}.results`),
  };
}

export function validateRetention(value: unknown, path = "$"): Retention {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["rounds", "days"], path);
  return {
    rounds: asInt(obj.rounds, `${path}.rounds`),
    days: asInt(obj.days, `${path}.days`),
  };
}

export function validateRetentionResponse(
  value: unknown,
  path = "$",
): RetentionResponse {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["rounds", "days", "defaults", "min", "max"], path);
  return {
    rounds: asInt(obj.rounds, `${path}.rounds`),
    days: asInt(obj.days, `${path}.days`),
    defaults: validateRetention(obj.defaults, `${path}.defaults`),
    min: validateRetention(obj.min, `${path}.min`),
    max: validateRetention(obj.max, `${path}.max`),
  };
}

export function validateSubscription(value: unknown, path = "$"): Subscription {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    [
      "sku",
      "status",
      "is_trial",
      "total_licenses",
      "created_at",
      "next_lifecycle_at",
    ],
    path,
  );
  return {
    sku: asString(obj.sku, `${path}.sku`),
    status: asString(obj.status, `${path}.status`),
    is_trial: asBoolean(obj.is_trial, `${path}.is_trial`),
    total_licenses: asInt(obj.total_licenses, `${path}.total_licenses`),
    created_at: asNullableRfc3339(obj.created_at, `${path}.created_at`),
    next_lifecycle_at: asNullableRfc3339(
      obj.next_lifecycle_at,
      `${path}.next_lifecycle_at`,
    ),
  };
}

export function validateQueryError(value: unknown, path = "$"): QueryError {
  const obj = asObject(value, path);
  assertAllowedKeys(obj, ["code", "reason"], ["params"], path);
  const out: QueryError = {
    code: asString(obj.code, `${path}.code`),
    reason: asString(obj.reason, `${path}.reason`),
  };
  if ("params" in obj) {
    out.params = asOptionalParams(obj.params, `${path}.params`);
  }
  return out;
}

export function validateSubscriptionsResponse(
  value: unknown,
  path = "$",
): SubscriptionsResponse {
  const obj = asObject(value, path);
  assertExactKeys(
    obj,
    ["enabled", "checked_at", "subscriptions", "error"],
    path,
  );
  return {
    enabled: asBoolean(obj.enabled, `${path}.enabled`),
    checked_at: asNullableRfc3339(obj.checked_at, `${path}.checked_at`),
    subscriptions: asArray(
      obj.subscriptions,
      validateSubscription,
      `${path}.subscriptions`,
    ),
    error:
      obj.error === null
        ? null
        : validateQueryError(obj.error, `${path}.error`),
  };
}

export function validateTransitKey(value: unknown, path = "$"): TransitKey {
  const obj = asObject(value, path);
  assertExactKeys(obj, ["kid", "public_key"], path);
  const publicKey = asString(obj.public_key, `${path}.public_key`);
  if (!/^[A-Za-z0-9_-]{87}$/.test(publicKey)) {
    fail(`${path}.public_key`, "expected 65 bytes in base64url");
  }
  return { kid: asString(obj.kid, `${path}.kid`), public_key: publicKey };
}
