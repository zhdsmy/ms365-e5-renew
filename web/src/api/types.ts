import type { Locale } from "../i18n/locales";

export type ApiErrorCode =
  | "unauthorized"
  | "invalid_token"
  | "not_found"
  | "account_not_found"
  | "busy"
  | "paused"
  | "bad_request"
  | "invalid_json"
  | "trailing_json"
  | "body_too_large"
  | "body_read_failed"
  | "invalid_enabled"
  | "invalid_account_name"
  | "account_exists"
  | "invalid_auth"
  | "invalid_username"
  | "invalid_client_id"
  | "invalid_tenant"
  | "secret_required"
  | "secret_empty"
  | "secret_too_long"
  | "secret_unreadable"
  | "no_changes"
  | "invalid_notify_mode"
  | "invalid_notify_locale"
  | "invalid_notify_channel"
  | "invalid_bark_url"
  | "invalid_telegram_token"
  | "invalid_telegram_chat_id"
  | "invalid_telegram_api_url"
  | "telegram_incomplete"
  | "notify_disabled"
  | "notify_no_channel"
  | "invalid_retention_rounds"
  | "invalid_retention_days"
  | "method_not_allowed"
  | "sign_in_failed"
  | "transit_key_changed"
  | "internal";

export type ErrorParams = Record<string, string | number>;

export interface ApiErrorBody {
  error: ApiErrorCode;
  message: string;
  params?: ErrorParams;
}

export interface HealthResponse {
  ok: true;
  version: string;
  /** Short git commit of the build; "" when unknown. */
  commit: string;
  auth_required: boolean;
}

export interface Counters {
  rounds: number;
  requests: number;
  ok: number;
  rejected: number;
  transient: number;
}

export interface TokenError {
  code: string;
  reason: string;
  params?: ErrorParams;
}

export interface Pause {
  code: string;
  reason: string;
  params?: ErrorParams;
  since: string;
  auto_resume_at: string | null;
}

export interface RoundSummary {
  id: number;
  started_at: string;
  finished_at: string;
  requests: number;
  ok: number;
  rejected: number;
  transient: number;
  token_error: TokenError | null;
}

export type HttpMethod = "GET" | "PUT";
export type Outcome = "ok" | "rejected" | "transient";
export type AuthType = "password" | "client_secret";
export type AccountState = "idle" | "running" | "paused";

/** One Graph call. The endpoint is named by its catalog ID, never its path. */
export interface Result {
  endpoint: number;
  permission: string;
  method: HttpMethod;
  status: number;
  outcome: Outcome;
  code: string;
  elapsed_ms: number;
}

export interface Round extends RoundSummary {
  results: Result[];
}

export interface AccountSummary {
  name: string;
  username: string;
  auth: AuthType;
  state: AccountState;
  next_run_at: string | null;
  last_round: RoundSummary | null;
  pause: Pause | null;
  today: Counters;
}

export interface EndpointStat {
  endpoint: number;
  permission: string;
  method: HttpMethod;
  calls: number;
  ok: number;
  rejected: number;
  transient: number;
  avg_ms: number;
  last_status: number;
  last_code: string;
  last_at: string | null;
}

export interface OverviewResponse {
  version: string;
  commit: string;
  started_at: string;
  now: string;
  timezone: string;
  today: Counters;
  yesterday: Counters;
  accounts: AccountSummary[];
}

export interface AccountDetailResponse {
  account: AccountSummary;
  last_round: Round | null;
  recent_rounds: RoundSummary[];
  endpoint_stats: EndpointStat[];
}

/** Graph permissions each sign-in mode needs, sorted. */
export interface EndpointPermissions {
  /** Delegated permissions for auth: password. */
  password: string[];
  /** Application permissions for auth: client_secret. */
  client_secret: string[];
}

/** "private" in release images; "example" when built from source as is. */
export type CatalogSource = "private" | "example";

/** Number of endpoints each sign-in mode calls from. */
export interface EndpointCounts {
  password: number;
  client_secret: number;
}

/** The compiled endpoint catalog, described without its paths. */
export interface EndpointsResponse {
  source: CatalogSource;
  counts: EndpointCounts;
  permissions: EndpointPermissions;
}

export interface PauseRequestBody {
  reason?: string;
}

export type NotifyMode = "inherit" | "off" | "custom";
export type NotifySource = "config" | "saved";
export type NotifyChannel = "bark" | "telegram";

export interface NotifyEvents {
  paused: boolean;
  resumed: boolean;
  resume_failed: boolean;
}

/** A stored channel URL; the full URL is never returned. */
export interface SecretURL {
  set: boolean;
  hint: string;
  /** False when switched off: the URL is kept but nothing is sent. */
  enabled: boolean;
}

/** A Telegram channel. The bot token is never returned. */
export interface TelegramChannel {
  /** Bot token and chat ID are saved. */
  set: boolean;
  token_hint: string;
  chat_id: string;
  /** "" means https://api.telegram.org. */
  api_url: string;
  /** False when switched off: the settings are kept but nothing is sent. */
  enabled: boolean;
}

export interface NotifyTarget {
  bark: SecretURL;
  telegram: TelegramChannel;
  events: NotifyEvents;
}

export interface AccountNotify {
  name: string;
  mode: NotifyMode;
  target: NotifyTarget;
}

export interface NotifySettingsResponse {
  source: NotifySource;
  locale: Locale;
  global: NotifyTarget;
  accounts: AccountNotify[];
}

/** Missing or null keeps the stored value; "" clears it. */
export interface NotifyUpdate {
  bark_url?: string | null;
  telegram_bot_token?: string | null;
  telegram_chat_id?: string | null;
  telegram_api_url?: string | null;
  bark_enabled?: boolean | null;
  telegram_enabled?: boolean | null;
  events?: NotifyEvents | null;
}

/** Body of PUT /api/notify. */
export interface GlobalNotifyUpdate extends NotifyUpdate {
  locale?: Locale | null;
}

export interface ChannelResult {
  channel: NotifyChannel;
  ok: boolean;
  status: number;
  error: string;
  /** The service's own error text (Telegram), else "". */
  detail: string;
}

/** Body of POST /api/notify/test: unsaved edits used for this test only. */
export interface NotifyTestRequest extends NotifyUpdate {
  account?: string;
  /** Tests only this channel, even when switched off; omitted tests every channel that is on. */
  channel?: NotifyChannel;
}

export interface NotifyTestResponse {
  results: ChannelResult[];
}

/** Rounds kept per account, and days of daily counters (today included). */
export interface Retention {
  rounds: number;
  days: number;
}

/** GET and PUT /api/retention: the saved values with defaults and bounds. */
export interface RetentionResponse extends Retention {
  defaults: Retention;
  min: Retention;
  max: Retention;
}

/** Body of PUT /api/retention. Missing or null keeps the stored value. */
export interface RetentionUpdate {
  rounds?: number | null;
  days?: number | null;
}

/** Graph status value, kept as is; newer values may appear. */
export type SubscriptionStatus =
  | "Enabled"
  | "Warning"
  | "Suspended"
  | "LockedOut"
  | "Deleted"
  | (string & {});

export interface Subscription {
  sku: string;
  status: SubscriptionStatus;
  is_trial: boolean;
  total_licenses: number;
  created_at: string | null;
  /** When the status changes next unless renewed; the expiry for "Enabled". */
  next_lifecycle_at: string | null;
}

export interface QueryError {
  code: string;
  reason: string;
  params?: ErrorParams;
}

export interface SubscriptionsResponse {
  /** The lookup is on for this account; off by default. */
  enabled: boolean;
  /** When Graph was read; null while the lookup is off. */
  checked_at: string | null;
  subscriptions: Subscription[];
  error: QueryError | null;
}

/** The service's key for sealing secrets; it changes on every restart. */
export interface TransitKey {
  kid: string;
  /** base64url without padding: a 65-byte uncompressed P-256 point. */
  public_key: string;
}

/** A password or client secret encrypted in the browser. See lib/seal.ts. */
export interface SealedSecret {
  kid: string;
  epk: string;
  iv: string;
  ct: string;
}

export interface AccountInput {
  name: string;
  auth: AuthType;
  username: string;
  client_id: string;
  /** "" uses the default for the sign-in mode. */
  tenant: string;
  secret: SealedSecret;
}

/** A missing field keeps the stored value. */
export interface AccountUpdate {
  username?: string;
  client_id?: string;
  tenant?: string;
  secret?: SealedSecret;
}
