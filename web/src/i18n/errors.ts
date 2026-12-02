import { ApiError } from "../api/client";
import type {
  ChannelResult,
  ErrorParams,
  Pause,
  QueryError,
  TokenError,
} from "../api/types";
import { getAadstsReason } from "../lib/signInFixes";
import { DEFAULT_LOCALE, getMessages, type Locale } from "./index";

const AADSTS_RE = /^AADSTS\d+$/;
const OAUTH_REJECT_CODES = new Set([
  "invalid_grant",
  "invalid_client",
  "unauthorized_client",
  "invalid_request",
  "consent_required",
]);

function numParam(params: ErrorParams | undefined, key: string): number | undefined {
  const v = params?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function strParam(params: ErrorParams | undefined, key: string): string | undefined {
  const v = params?.[key];
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function formatSignInCause(
  cause: string | undefined,
  params: ErrorParams | undefined,
  locale: Locale,
): string | null {
  const se = getMessages(locale).serverErrors;
  const status = numParam(params, "status");
  switch (cause) {
    case "http_unavailable":
      return status !== undefined ? se.tokenUnavailable(status) : null;
    case "http_error":
      return status !== undefined
        ? se.tokenEndpointError(status, strParam(params, "oauth_error"))
        : null;
    case "timeout":
      return se.causeTimeout;
    case "network":
      return se.causeNetwork;
    case "canceled":
      return se.causeCanceled;
    default:
      return null;
  }
}

/**
 * Formats an API or runtime error in the active locale using stable error codes
 * and params, falling back to the server's English message for unknown codes.
 */
export function formatApiError(
  err: unknown,
  locale: Locale = DEFAULT_LOCALE,
  fallback?: string,
): string {
  const m = getMessages(locale);
  const se = m.serverErrors;

  if (err instanceof ApiError) {
    if (err.code === "sign_in_failed") {
      const code = strParam(err.params, "code");
      if (code) {
        const known = getAadstsReason(code, locale);
        return known
          ? se.signInRejectedFormat(code, known)
          : se.signInFailedCode(code);
      }
      const cause = strParam(err.params, "cause");
      const detail = formatSignInCause(cause, err.params, locale);
      if (detail) {
        return se.signInUnreachable(detail);
      }
      // Fallback: try extracting an AADSTS code from legacy/unknown message.
      const match = /AADSTS\d+/.exec(err.message);
      if (match) {
        const known = getAadstsReason(match[0], locale);
        if (known) return se.signInRejectedFormat(match[0], known);
      }
      return err.message || se.internal;
    }

    switch (err.code) {
      case "network":
        return se.network;
      case "unauthorized":
        return se.unauthorized;
      case "invalid_token":
        return se.invalid_token;
      case "not_found":
        return se.not_found;
      case "account_not_found":
        return se.account_not_found;
      case "busy":
        return se.busy;
      case "paused":
        return se.paused;
      case "transit_key_changed":
        return se.transit_key_changed;
      case "method_not_allowed":
        return se.method_not_allowed;
      case "internal":
        return se.internal;
      case "bad_request":
        return se.bad_request;
      case "invalid_json":
        return se.invalid_json;
      case "trailing_json":
        return se.trailing_json;
      case "body_too_large":
        return se.body_too_large(numParam(err.params, "limit") ?? 4096);
      case "body_read_failed":
        return se.body_read_failed;
      case "invalid_enabled":
        return se.invalid_enabled;
      case "invalid_account_name":
        return se.invalid_account_name;
      case "account_exists":
        return se.account_exists;
      case "invalid_auth":
        return se.invalid_auth;
      case "invalid_username":
        return se.invalid_username;
      case "invalid_client_id":
        return se.invalid_client_id;
      case "invalid_tenant":
        return se.invalid_tenant;
      case "secret_required":
        return se.secret_required;
      case "secret_empty":
        return se.secret_empty;
      case "secret_too_long":
        return se.secret_too_long(numParam(err.params, "limit") ?? 1024);
      case "secret_unreadable":
        return se.secret_unreadable;
      case "no_changes":
        return se.no_changes;
      case "invalid_notify_mode":
        return se.invalid_notify_mode;
      case "invalid_notify_locale":
        return se.invalid_notify_locale;
      case "invalid_notify_channel":
        return se.invalid_notify_channel;
      case "invalid_bark_url":
        return se.invalid_bark_url;
      case "invalid_telegram_token":
        return se.invalid_telegram_token;
      case "invalid_telegram_chat_id":
        return se.invalid_telegram_chat_id;
      case "invalid_telegram_api_url":
        return se.invalid_telegram_api_url;
      case "telegram_incomplete":
        return se.telegram_incomplete;
      case "notify_disabled":
        return se.notify_disabled;
      case "notify_no_channel":
        return se.notify_no_channel;
      case "invalid_retention_rounds":
        return se.invalid_retention_rounds(
          numParam(err.params, "min") ?? 0,
          numParam(err.params, "max") ?? 0,
        );
      case "invalid_retention_days":
        return se.invalid_retention_days(
          numParam(err.params, "min") ?? 0,
          numParam(err.params, "max") ?? 0,
        );
      case "http_error":
        return se.httpFallback(err.status);
      default:
        return err.message || (err.status > 0 ? se.httpFallback(err.status) : m.common.unknownError);
    }
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback ?? m.common.tryAgainLater;
}

/**
 * Formats an account pause reason. Manual reasons typed by the user are shown
 * verbatim; empty manual pauses and system pause codes are localized.
 */
export function formatPauseReason(
  pause: Pick<Pause, "code" | "reason" | "params">,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const se = getMessages(locale).serverErrors;

  if (pause.code === "manual") {
    return pause.reason.trim() || se.manualPauseDefault;
  }
  if (pause.code === "all_rejected") {
    return se.allRejected(numParam(pause.params, "rejected") ?? 0);
  }
  if (pause.code === "probe_no_ok") {
    return se.probeNoOk;
  }
  const aadsts = getAadstsReason(pause.code, locale);
  if (aadsts) return aadsts;
  if (AADSTS_RE.test(pause.code) || OAUTH_REJECT_CODES.has(pause.code)) {
    return se.signInFailedCode(pause.code);
  }
  return pause.reason || pause.code;
}

/** Formats a round TokenError reason using its code and optional params. */
export function formatTokenErrorReason(
  tokenError: Pick<TokenError, "code" | "reason" | "params">,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const se = getMessages(locale).serverErrors;

  const aadsts = getAadstsReason(tokenError.code, locale);
  if (aadsts) return aadsts;
  if (AADSTS_RE.test(tokenError.code) || OAUTH_REJECT_CODES.has(tokenError.code)) {
    return se.signInFailedCode(tokenError.code);
  }
  const causeText = formatSignInCause(tokenError.code, tokenError.params, locale);
  if (causeText) return causeText;
  return tokenError.reason || tokenError.code;
}

/** Formats a subscription QueryError reason using its code and optional params. */
export function formatQueryErrorReason(
  queryError: Pick<QueryError, "code" | "reason" | "params">,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const se = getMessages(locale).serverErrors;

  const aadsts = getAadstsReason(queryError.code, locale);
  if (aadsts) return aadsts;
  if (AADSTS_RE.test(queryError.code) || OAUTH_REJECT_CODES.has(queryError.code)) {
    return se.signInFailedCode(queryError.code);
  }

  if (queryError.code === "decode") return se.subsDecode;
  if (queryError.code === "token") return se.subsToken;
  if (
    queryError.code === "timeout" ||
    queryError.code === "network" ||
    queryError.code === "canceled"
  ) {
    return se.subsNetwork;
  }

  const status = numParam(queryError.params, "status");
  if (status === 403) return se.subsForbidden;
  if (status !== undefined && status > 0) {
    const outcome = strParam(queryError.params, "outcome");
    if (outcome === "rejected" || (status >= 400 && status < 500 && status !== 429)) {
      return se.subsRejected(status);
    }
    return se.subsTransient(status);
  }

  return queryError.reason || queryError.code;
}

/** Channel names are brand names and are not translated. */
export const CHANNEL_NAMES: Record<ChannelResult["channel"], string> = {
  bark: "Bark",
  telegram: "Telegram",
};

/** Formats one channel test delivery outcome. */
export function formatChannelResult(
  result: ChannelResult,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const m = getMessages(locale);
  const channelName = CHANNEL_NAMES[result.channel];
  if (result.ok) {
    return m.notify.channelOk(channelName);
  }
  let detail = result.error || m.common.unknownError;
  if (result.status > 0) {
    detail = result.detail
      ? m.notify.httpStatusDetail(result.status, result.detail)
      : m.notify.httpStatus(result.status);
  }
  return m.notify.channelFail(channelName, detail);
}
