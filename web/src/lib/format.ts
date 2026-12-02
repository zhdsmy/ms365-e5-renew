import type { Counters, EndpointStat } from "../api/types";
import { DEFAULT_LOCALE, getMessages, type Locale } from "../i18n";

const intFormatCache = new Map<Locale, Intl.NumberFormat>();
const dec1FormatCache = new Map<Locale, Intl.NumberFormat>();
const pct0FormatCache = new Map<Locale, Intl.NumberFormat>();
const pct1FormatCache = new Map<Locale, Intl.NumberFormat>();
const rtfCache = new Map<Locale, Intl.RelativeTimeFormat>();
const dtfCache = new Map<string, Intl.DateTimeFormat>();

function getIntFormat(locale: Locale): Intl.NumberFormat {
  let fmt = intFormatCache.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale);
    intFormatCache.set(locale, fmt);
  }
  return fmt;
}

function getDec1Format(locale: Locale): Intl.NumberFormat {
  let fmt = dec1FormatCache.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    dec1FormatCache.set(locale, fmt);
  }
  return fmt;
}

function getPercentFormat(locale: Locale, decimals: 0 | 1): Intl.NumberFormat {
  const cache = decimals === 0 ? pct0FormatCache : pct1FormatCache;
  let fmt = cache.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, {
      style: "percent",
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    cache.set(locale, fmt);
  }
  return fmt;
}

function getRelativeTimeFormat(locale: Locale): Intl.RelativeTimeFormat {
  let fmt = rtfCache.get(locale);
  if (!fmt) {
    fmt = new Intl.RelativeTimeFormat(locale, { numeric: "always" });
    rtfCache.set(locale, fmt);
  }
  return fmt;
}

function getDateTimeFormat(
  locale: Locale,
  key: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const cacheKey = `${locale}:${key}`;
  let fmt = dtfCache.get(cacheKey);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    dtfCache.set(cacheKey, fmt);
  }
  return fmt;
}

export function formatRelativeTime(
  iso: string,
  nowMs: number,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const targetMs = Date.parse(iso);
  if (Number.isNaN(targetMs) || Number.isNaN(nowMs)) return "—";

  const diffMs = targetMs - nowMs;
  const isFuture = diffMs > 0;
  const sign = isFuture ? 1 : -1;
  const absSec = Math.abs(diffMs) / 1000;

  if (absSec < 5) {
    const m = getMessages(locale).format;
    return isFuture ? m.soon : m.justNow;
  }

  const rtf = getRelativeTimeFormat(locale);
  if (absSec < 60) {
    return rtf.format(sign * Math.round(absSec), "second");
  }

  const absMin = absSec / 60;
  if (absMin < 60) {
    return rtf.format(sign * Math.round(absMin), "minute");
  }

  const absHour = absMin / 60;
  if (absHour < 24) {
    return rtf.format(sign * Math.round(absHour), "hour");
  }

  const absDay = absHour / 24;
  return rtf.format(sign * Math.round(absDay), "day");
}

export function formatFullLocalTime(
  iso: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return getDateTimeFormat(locale, "full", {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(date);
}

/**
 * UTC calendar date, e.g. "Jan 30, 2027". Graph subscription dates are UTC days
 * (an expiry is 23:59:59Z), and the developer dashboard shows that day.
 */
export function formatUtcDate(
  iso: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return getDateTimeFormat(locale, "utcDate", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

/** Calendar days from today (local) to the UTC date of iso; negative once past. */
export function daysUntil(iso: string, nowMs: number): number {
  const target = new Date(iso);
  const now = new Date(nowMs);
  const targetDay = Date.UTC(
    target.getUTCFullYear(),
    target.getUTCMonth(),
    target.getUTCDate(),
  );
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetDay - today) / 86_400_000);
}

export function formatAbsoluteTime(
  iso: string,
  options?: { nowMs?: number; includeSeconds?: boolean; locale?: Locale },
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";

  const locale = options?.locale ?? DEFAULT_LOCALE;
  const includeSeconds = options?.includeSeconds ?? true;
  const timeOpts: Intl.DateTimeFormatOptions = includeSeconds
    ? { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }
    : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  const secKey = includeSeconds ? "s" : "m";

  if (options?.nowMs !== undefined && !Number.isNaN(options.nowMs)) {
    const now = new Date(options.nowMs);
    const sameYear = date.getFullYear() === now.getFullYear();
    const sameDay =
      sameYear &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();

    if (sameDay) {
      return getDateTimeFormat(locale, `time-${secKey}`, timeOpts).format(date);
    }
    if (sameYear) {
      return getDateTimeFormat(locale, `md-${secKey}`, {
        month: "short",
        day: "numeric",
        ...timeOpts,
      }).format(date);
    }
  }

  return getDateTimeFormat(locale, `ymd-${secKey}`, {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...timeOpts,
  }).format(date);
}

export function formatDurationMs(
  ms: number,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) {
    return `${formatCount(Math.round(ms), locale)} ms`;
  }
  if (ms < 60_000) {
    return `${getDec1Format(locale).format(ms / 1000)} s`;
  }
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.round((ms % 60_000) / 1000);
  const fmt = getMessages(locale).format;
  if (seconds === 60) {
    return fmt.durationMinSec(minutes + 1, 0);
  }
  return fmt.durationMinSec(minutes, seconds);
}

export function formatRoundDuration(
  startedAt: string,
  finishedAt: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(finishedAt);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return "—";
  return formatDurationMs(Math.max(0, endMs - startMs), locale);
}

export function formatCount(
  value: number,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (!Number.isFinite(value)) return "0";
  return getIntFormat(locale).format(Math.trunc(value));
}

export function computeSuccessRate(
  counters: Pick<Counters, "requests" | "ok">,
): number | null {
  if (counters.requests <= 0) return null;
  const clampedOk = Math.max(0, Math.min(counters.ok, counters.requests));
  return Math.round((clampedOk / counters.requests) * 1000) / 10;
}

export function formatSuccessRate(
  counters: Pick<Counters, "requests" | "ok">,
  locale: Locale = DEFAULT_LOCALE,
): string {
  const rate = computeSuccessRate(counters);
  if (rate === null) return "—";
  if (rate === 100 || rate === 0) {
    return getPercentFormat(locale, 0).format(rate / 100);
  }
  return getPercentFormat(locale, 1).format(rate / 100);
}

export function formatCounterBreakdown(
  counters: Pick<Counters, "ok" | "rejected" | "transient">,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return `${formatCount(counters.ok, locale)} / ${formatCount(counters.rejected, locale)} / ${formatCount(counters.transient, locale)}`;
}

/** Catalog endpoint ID as shown in tables, e.g. 7 -> "#07". */
export function formatEndpointId(id: number): string {
  return `#${String(id).padStart(2, "0")}`;
}

export function getEndpointFailureCount(
  stat: Pick<EndpointStat, "rejected" | "transient">,
): number {
  return stat.rejected + stat.transient;
}
