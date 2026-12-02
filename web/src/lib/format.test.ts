import { describe, expect, it } from "vitest";
import {
  computeSuccessRate,
  daysUntil,
  formatAbsoluteTime,
  formatCount,
  formatCounterBreakdown,
  formatDurationMs,
  formatEndpointId,
  formatFullLocalTime,
  formatRelativeTime,
  formatRoundDuration,
  formatSuccessRate,
  formatUtcDate,
  getEndpointFailureCount,
} from "./format";

describe("formatRelativeTime", () => {
  const now = Date.parse("2026-11-30T15:00:00Z");

  it("formats near-zero differences per locale", () => {
    expect(formatRelativeTime("2026-11-30T15:00:00Z", now, "en")).toBe("just now");
    expect(formatRelativeTime("2026-11-30T14:59:57Z", now, "en")).toBe("just now");
    expect(formatRelativeTime("2026-11-30T15:00:03Z", now, "en")).toBe("in a moment");

    expect(formatRelativeTime("2026-11-30T15:00:00Z", now, "zh-CN")).toBe("刚刚");
    expect(formatRelativeTime("2026-11-30T15:00:03Z", now, "zh-CN")).toBe("即将");
    expect(formatRelativeTime("2026-11-30T15:00:00Z", now, "ja")).toBe("たった今");
  });

  it("formats future and past intervals using Intl.RelativeTimeFormat", () => {
    expect(formatRelativeTime("2026-11-30T15:00:08Z", now, "en")).toBe("in 8 seconds");
    expect(formatRelativeTime("2026-11-30T15:03:00Z", now, "en")).toBe("in 3 minutes");
    expect(formatRelativeTime("2026-11-30T17:00:00Z", now, "en")).toBe("in 2 hours");
    expect(formatRelativeTime("2026-12-03T15:00:00Z", now, "en")).toBe("in 3 days");

    expect(formatRelativeTime("2026-11-30T14:59:40Z", now, "en")).toBe("20 seconds ago");
    expect(formatRelativeTime("2026-11-30T14:59:00Z", now, "en")).toBe("1 minute ago");
    expect(formatRelativeTime("2026-11-30T13:00:00Z", now, "en")).toBe("2 hours ago");
    expect(formatRelativeTime("2026-11-28T15:00:00Z", now, "en")).toBe("2 days ago");

    expect(formatRelativeTime("2026-11-30T15:03:00Z", now, "zh-CN")).toContain("3");
    expect(formatRelativeTime("2026-11-30T15:03:00Z", now, "ja")).toContain("3");
  });

  it("returns em dash for invalid timestamps", () => {
    expect(formatRelativeTime("not-a-date", now)).toBe("—");
    expect(formatRelativeTime("2026-11-30T15:00:00Z", Number.NaN)).toBe("—");
  });
});

describe("formatAbsoluteTime & formatFullLocalTime", () => {
  it("formats local date and compacts same-day timestamps", () => {
    const base = new Date(2026, 10, 30, 14, 20, 10);
    const sameDay = new Date(2026, 10, 30, 14, 25, 30);
    const otherDay = new Date(2026, 10, 29, 9, 5, 4);
    const otherYear = new Date(2025, 11, 31, 23, 59, 59);

    expect(formatFullLocalTime(sameDay.toISOString(), "en")).toContain("2026");
    expect(
      formatAbsoluteTime(sameDay.toISOString(), { nowMs: base.getTime(), locale: "en" }),
    ).toBe("14:25:30");
    expect(
      formatAbsoluteTime(sameDay.toISOString(), {
        nowMs: base.getTime(),
        includeSeconds: false,
        locale: "en",
      }),
    ).toBe("14:25");
    expect(
      formatAbsoluteTime(otherDay.toISOString(), { nowMs: base.getTime(), locale: "en" }),
    ).toContain("09:05:04");
    expect(
      formatAbsoluteTime(otherYear.toISOString(), { nowMs: base.getTime(), locale: "en" }),
    ).toContain("2025");
    expect(formatAbsoluteTime("invalid")).toBe("—");
    expect(formatFullLocalTime("invalid")).toBe("—");
  });
});

describe("formatUtcDate & daysUntil", () => {
  // Graph puts a subscription expiry at the end of the UTC day.
  const expiry = "2027-01-30T23:59:59Z";

  it("shows the UTC day in any time zone", () => {
    expect(formatUtcDate(expiry, "en")).toBe("Jan 30, 2027");
    expect(formatUtcDate("2022-03-25T00:00:00Z", "en")).toBe("Mar 25, 2022");
    expect(formatUtcDate(expiry, "zh-CN")).toBe("2027年1月30日");
    expect(formatUtcDate(expiry, "ja")).toBe("2027/01/30");
    expect(formatUtcDate("invalid")).toBe("—");
  });

  it("counts calendar days from the local today", () => {
    expect(daysUntil(expiry, new Date(2026, 11, 1, 0, 30).getTime())).toBe(60);
    expect(daysUntil(expiry, new Date(2026, 11, 1, 23, 59).getTime())).toBe(60);
    expect(daysUntil(expiry, new Date(2026, 10, 30, 23, 59).getTime())).toBe(61);
    expect(daysUntil(expiry, new Date(2027, 0, 30, 12, 0).getTime())).toBe(0);
    expect(daysUntil(expiry, new Date(2027, 1, 1, 9, 0).getTime())).toBe(-2);
  });
});

describe("duration and counter formatting", () => {
  it("formats milliseconds, seconds, and minute durations", () => {
    expect(formatDurationMs(323, "en")).toBe("323 ms");
    expect(formatEndpointId(7)).toBe("#07");
    expect(formatEndpointId(34)).toBe("#34");
    expect(formatDurationMs(8021, "en")).toBe("8.0 s");
    expect(formatDurationMs(30000, "en")).toBe("30.0 s");
    expect(formatDurationMs(95000, "en")).toBe("1m 35s");
    expect(formatDurationMs(119600, "en")).toBe("2m 0s");
    expect(formatDurationMs(95000, "zh-CN")).toBe("1 分 35 秒");
    expect(formatDurationMs(119600, "zh-CN")).toBe("2 分 0 秒");
    expect(formatDurationMs(95000, "ja")).toBe("1分 35秒");
    expect(formatDurationMs(-1)).toBe("—");
  });

  it("computes round duration from start and finish timestamps", () => {
    expect(
      formatRoundDuration("2026-11-30T14:43:44Z", "2026-11-30T14:44:15Z", "en"),
    ).toBe("31.0 s");
    expect(formatRoundDuration("bad", "2026-11-30T14:44:15Z")).toBe("—");
  });

  it("formats counts, success rates, breakdowns and endpoint failure counts", () => {
    expect(formatCount(1094, "en")).toBe("1,094");
    expect(formatCount(0, "en")).toBe("0");

    expect(computeSuccessRate({ requests: 0, ok: 0 })).toBeNull();
    expect(formatSuccessRate({ requests: 0, ok: 0 })).toBe("—");
    expect(formatSuccessRate({ requests: 85, ok: 82 }, "en")).toBe("96.5%");
    expect(formatSuccessRate({ requests: 25, ok: 25 }, "en")).toBe("100%");
    expect(formatSuccessRate({ requests: 10, ok: 0 }, "en")).toBe("0%");

    expect(
      formatCounterBreakdown({ ok: 16, rejected: 0, transient: 2 }, "en"),
    ).toBe("16 / 0 / 2");
    expect(getEndpointFailureCount({ rejected: 1, transient: 2 })).toBe(3);
  });
});
