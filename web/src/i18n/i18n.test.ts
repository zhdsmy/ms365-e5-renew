import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "../api/client";
import {
  DEFAULT_LOCALE,
  detectBrowserLocale,
  getInitialLocale,
  getMessages,
  getStoredLocale,
  isLocale,
  LOCALE_STORAGE_KEY,
  LOCALES,
  matchBrowserLanguage,
  saveLocale,
} from "./index";
import {
  formatApiError,
  formatChannelResult,
  formatPauseReason,
  formatQueryErrorReason,
  formatTokenErrorReason,
} from "./errors";
import { plural } from "./plural";

function makeMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe("browser language detection and locale persistence", () => {
  const origStorageDesc = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );

  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: makeMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (origStorageDesc) {
      Object.defineProperty(globalThis, "localStorage", origStorageDesc);
    } else {
      delete (globalThis as Record<string, unknown>).localStorage;
    }
  });

  it("maps browser BCP 47 tags according to locale rules", () => {
    expect(matchBrowserLanguage("zh-TW")).toBe("zh-TW");
    expect(matchBrowserLanguage("zh-HK")).toBe("zh-TW");
    expect(matchBrowserLanguage("zh-MO")).toBe("zh-TW");
    expect(matchBrowserLanguage("zh-Hant")).toBe("zh-TW");
    expect(matchBrowserLanguage("zh-Hant-TW")).toBe("zh-TW");
    expect(matchBrowserLanguage("zh-Hant-HK")).toBe("zh-TW");

    expect(matchBrowserLanguage("zh")).toBe("zh-CN");
    expect(matchBrowserLanguage("zh-CN")).toBe("zh-CN");
    expect(matchBrowserLanguage("zh-SG")).toBe("zh-CN");
    expect(matchBrowserLanguage("zh-Hans")).toBe("zh-CN");
    expect(matchBrowserLanguage("zh-Hans-CN")).toBe("zh-CN");

    expect(matchBrowserLanguage("ja")).toBe("ja");
    expect(matchBrowserLanguage("ja-JP")).toBe("ja");

    expect(matchBrowserLanguage("en")).toBe("en");
    expect(matchBrowserLanguage("en-GB")).toBe("en");
    expect(matchBrowserLanguage("en-US")).toBe("en");

    expect(matchBrowserLanguage("fr")).toBeNull();
    expect(matchBrowserLanguage("de-DE")).toBeNull();
    expect(matchBrowserLanguage("")).toBeNull();
  });

  it("walks navigator.languages in order and falls back to DEFAULT_LOCALE", () => {
    expect(detectBrowserLocale(["fr", "zh-HK", "en-US"])).toBe("zh-TW");
    expect(detectBrowserLocale(["de", "zh-Hant-TW"])).toBe("zh-TW");
    expect(detectBrowserLocale(["zh-SG", "en-GB"])).toBe("zh-CN");
    expect(detectBrowserLocale(["es", "ja-JP", "en"])).toBe("ja");
    expect(detectBrowserLocale(["en-GB", "zh-CN"])).toBe("en");
    expect(detectBrowserLocale(["fr", "de"])).toBe(DEFAULT_LOCALE);
    expect(detectBrowserLocale([])).toBe(DEFAULT_LOCALE);
  });

  it("prefers a valid saved choice and falls back to detection on invalid stored values", () => {
    saveLocale("ja");
    expect(getStoredLocale()).toBe("ja");
    expect(getInitialLocale(["zh-CN"])).toBe("ja");

    // Invalid stored value triggers browser detection without overwriting storage.
    localStorage.setItem(LOCALE_STORAGE_KEY, "xx-INVALID");
    expect(getStoredLocale()).toBeNull();
    expect(getInitialLocale(["zh-HK"])).toBe("zh-TW");
    expect(getInitialLocale(["fr"])).toBe("en");
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("xx-INVALID");

    // Detection never writes to localStorage when unset.
    localStorage.removeItem(LOCALE_STORAGE_KEY);
    expect(getInitialLocale(["zh-SG"])).toBe("zh-CN");
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
  });

  it("validates supported locales strictly", () => {
    for (const loc of LOCALES) {
      expect(isLocale(loc)).toBe(true);
    }
    expect(isLocale("zh")).toBe(false);
    expect(isLocale("en-US")).toBe(false);
    expect(isLocale(null)).toBe(false);
  });
});

describe("interpolation and plurals", () => {
  it("handles English singular/plural via Intl.PluralRules", () => {
    expect(plural("en", 0, { one: "round", other: "rounds" })).toBe("rounds");
    expect(plural("en", 1, { one: "round", other: "rounds" })).toBe("round");
    expect(plural("en", 2, { one: "round", other: "rounds" })).toBe("rounds");

    const en = getMessages("en");
    expect(en.format.rounds(1, "1")).toBe("1 round");
    expect(en.format.rounds(5, "5")).toBe("5 rounds");
    expect(en.format.requests(1, "1")).toBe("1 request");
    expect(en.format.requests(0, "0")).toBe("0 requests");
    expect(en.format.daysLeft(1, "1")).toBe("1 day left");
    expect(en.format.daysLeft(60, "60")).toBe("60 days left");
    expect(en.format.daysPast(1, "1")).toBe("1 day overdue");
    expect(en.format.daysPast(3, "3")).toBe("3 days overdue");
    expect(en.addAccount.step5Item2(1)).toContain("1 permission");
    expect(en.addAccount.step5Item2(14)).toContain("14 permissions");
    expect(en.addAccount.authPasswordDesc(1)).toContain("1 endpoint");
    expect(en.addAccount.authPasswordDesc(34)).toContain("34 endpoints");
  });

  it("keeps rich-text {slot} placeholders consistent across all four locales", () => {
    const extractSlots = (value: string): string[] =>
      [...value.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]).sort();

    function collectStrings(obj: unknown, prefix = ""): Record<string, string> {
      const out: Record<string, string> = {};
      if (typeof obj === "string") {
        out[prefix] = obj;
      } else if (Array.isArray(obj)) {
        obj.forEach((v, i) => Object.assign(out, collectStrings(v, `${prefix}[${i}]`)));
      } else if (typeof obj === "object" && obj !== null) {
        for (const [k, v] of Object.entries(obj)) {
          Object.assign(out, collectStrings(v, prefix ? `${prefix}.${k}` : k));
        }
      }
      return out;
    }

    const ref = collectStrings(getMessages("en"));
    for (const loc of LOCALES) {
      if (loc === "en") continue;
      const cur = collectStrings(getMessages(loc));
      for (const [key, enVal] of Object.entries(ref)) {
        expect(extractSlots(cur[key] ?? ""), `${loc}:${key}`).toEqual(
          extractSlots(enVal),
        );
      }
    }
  });
});

describe("server error and reason code mapping with fallback", () => {
  it("maps known API error codes and params across locales", () => {
    const busy = new ApiError(409, "busy", "Account is already running");
    expect(formatApiError(busy, "en")).toBe("This account is currently running");
    expect(formatApiError(busy, "zh-CN")).toBe("该账号正在运行");
    expect(formatApiError(busy, "zh-TW")).toBe("此帳號正在執行中");
    expect(formatApiError(busy, "ja")).toBe("このアカウントは実行中です");

    const tooLarge = new ApiError(400, "body_too_large", "too big", { limit: 4096 });
    expect(formatApiError(tooLarge, "en")).toContain("4 KiB");
    expect(formatApiError(tooLarge, "ja")).toContain("4 KiB");

    const secretLong = new ApiError(400, "secret_too_long", "too long", { limit: 1024 });
    expect(formatApiError(secretLong, "en")).toContain("1024 bytes");
    expect(formatApiError(secretLong, "zh-TW")).toContain("1024 位元組");

    const signInRejected = new ApiError(422, "sign_in_failed", "AADSTS50126: bad", {
      code: "AADSTS50126",
    });
    expect(formatApiError(signInRejected, "en")).toBe(
      "AADSTS50126: Incorrect username or password",
    );
    expect(formatApiError(signInRejected, "zh-CN")).toBe(
      "AADSTS50126：用户名或密码错误",
    );
    expect(formatApiError(signInRejected, "ja")).toContain("AADSTS50126");

    const signInUnavailable = new ApiError(502, "sign_in_failed", "fallback", {
      cause: "http_unavailable",
      status: 503,
    });
    expect(formatApiError(signInUnavailable, "en")).toContain("HTTP 503");
    expect(formatApiError(signInUnavailable, "zh-CN")).toContain("HTTP 503");
  });

  it("falls back to server text for unknown codes", () => {
    const unknown = new ApiError(418, "teapot_error", "Short and stout");
    for (const loc of LOCALES) {
      expect(formatApiError(unknown, loc)).toBe("Short and stout");
    }
  });

  it("maps pause reasons, preserves user manual text, and localizes empty manual pause", () => {
    // Free text typed by the operator stays verbatim.
    for (const loc of LOCALES) {
      expect(
        formatPauseReason({ code: "manual", reason: "Rotating secret" }, loc),
      ).toBe("Rotating secret");
    }
    // Empty manual pause reason uses localized default.
    expect(formatPauseReason({ code: "manual", reason: "" }, "en")).toBe("Manual pause");
    expect(formatPauseReason({ code: "manual", reason: "" }, "zh-CN")).toBe("手动暂停");
    expect(formatPauseReason({ code: "manual", reason: "" }, "zh-TW")).toBe("手動暫停");
    expect(formatPauseReason({ code: "manual", reason: "" }, "ja")).toBe("手動一時停止");

    // all_rejected uses rejected param.
    expect(
      formatPauseReason(
        { code: "all_rejected", reason: "fallback", params: { rejected: 12 } },
        "en",
      ),
    ).toContain("12 rejected");
    expect(
      formatPauseReason(
        { code: "all_rejected", reason: "fallback", params: { rejected: 12 } },
        "zh-CN",
      ),
    ).toContain("12 次");

    // AADSTS code uses frontend table regardless of server reason.
    expect(
      formatPauseReason(
        { code: "AADSTS7000215", reason: "English fallback" },
        "ja",
      ),
    ).toBe("クライアント シークレットが正しくありません");

    // Unknown pause code falls back to server reason.
    expect(
      formatPauseReason(
        { code: "future_pause_code", reason: "Custom server prose" },
        "ja",
      ),
    ).toBe("Custom server prose");
  });

  it("maps token errors, subscription query errors and channel test results with fallback", () => {
    expect(
      formatTokenErrorReason(
        { code: "AADSTS50020", reason: "fallback" },
        "en",
      ),
    ).toBe("Sign-in failed (AADSTS50020)");
    expect(
      formatTokenErrorReason(
        { code: "http_unavailable", reason: "fallback", params: { status: 503 } },
        "zh-CN",
      ),
    ).toContain("HTTP 503");
    expect(
      formatTokenErrorReason({ code: "mystery", reason: "Server text" }, "en"),
    ).toBe("Server text");

    expect(
      formatQueryErrorReason(
        { code: "Authorization_RequestDenied", reason: "fallback", params: { status: 403 } },
        "en",
      ),
    ).toContain("HTTP 403");
    expect(
      formatQueryErrorReason({ code: "decode", reason: "fallback" }, "ja"),
    ).toContain("Microsoft Graph");
    expect(
      formatQueryErrorReason({ code: "unknown_graph", reason: "Server fallback" }, "zh-TW"),
    ).toBe("Server fallback");

    expect(
      formatChannelResult(
        { channel: "telegram", ok: true, status: 200, error: "", detail: "" },
        "en",
      ),
    ).toBe("Telegram: succeeded");
    expect(
      formatChannelResult(
        { channel: "bark", ok: false, status: 400, error: "HTTP 400", detail: "" },
        "zh-CN",
      ),
    ).toBe("Bark：失败（HTTP 400）");
  });
});
