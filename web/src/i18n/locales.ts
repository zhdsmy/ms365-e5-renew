/**
 * UI languages. A saved valid choice under LOCALE_STORAGE_KEY wins. Without
 * one, the app follows navigator.languages (zh-TW/HK/MO/Hant -> zh-TW, other
 * zh -> zh-CN, ja -> ja, en -> en) and falls back to DEFAULT_LOCALE. Only an
 * explicit menu choice is saved, never the detected locale. Scripts that need
 * a fixed language (screenshots, tests) set LOCALE_STORAGE_KEY before load.
 */
export const LOCALES = ["en", "zh-CN", "zh-TW", "ja"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

export const LOCALE_STORAGE_KEY = "ms365_e5_renew_locale";

/** Names shown in the language menu, each in its own language. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  ja: "日本語",
};
