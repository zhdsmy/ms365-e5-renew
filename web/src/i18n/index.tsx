import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  LOCALES,
  type Locale,
} from "./locales";
import { en, type Messages } from "./messages/en";
import { ja } from "./messages/ja";
import { zhCN } from "./messages/zh-CN";
import { zhTW } from "./messages/zh-TW";

export {
  DEFAULT_LOCALE,
  LOCALE_NAMES,
  LOCALE_STORAGE_KEY,
  LOCALES,
  type Locale,
} from "./locales";
export type { Messages } from "./messages/en";

const DICTIONARIES: Record<Locale, Messages> = {
  en,
  "zh-CN": zhCN,
  "zh-TW": zhTW,
  ja,
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/**
 * Maps a single BCP 47 tag to a supported UI locale, or null when unsupported.
 * zh-TW/HK/MO/Hant* -> zh-TW; other zh* -> zh-CN; ja* -> ja; en* -> en.
 */
export function matchBrowserLanguage(tag: string): Locale | null {
  const parts = tag.trim().toLowerCase().replace(/_/g, "-").split("-").filter(Boolean);
  const primary = parts[0];
  if (!primary) return null;

  if (primary === "zh") {
    const rest = parts.slice(1);
    if (rest.includes("hans")) return "zh-CN";
    if (
      rest.includes("hant") ||
      rest.includes("tw") ||
      rest.includes("hk") ||
      rest.includes("mo")
    ) {
      return "zh-TW";
    }
    return "zh-CN";
  }
  if (primary === "ja") return "ja";
  if (primary === "en") return "en";
  return null;
}

/** Walks preferred browser languages in order, falling back to DEFAULT_LOCALE. */
export function detectBrowserLocale(languages?: readonly string[]): Locale {
  let list = languages;
  if (list === undefined) {
    if (typeof navigator === "undefined") return DEFAULT_LOCALE;
    list =
      navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : [];
  }
  for (const tag of list) {
    const matched = matchBrowserLanguage(tag);
    if (matched) return matched;
  }
  return DEFAULT_LOCALE;
}

/** Returns the saved valid choice, or null when unset or invalid. */
export function getStoredLocale(): Locale | null {
  try {
    const raw = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isLocale(raw)) return raw;
  } catch {
    // Ignore storage access errors.
  }
  return null;
}

/** Resolves the initial locale without persisting a detected value. */
export function getInitialLocale(languages?: readonly string[]): Locale {
  return getStoredLocale() ?? detectBrowserLocale(languages);
}

export function saveLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage access errors.
  }
}

export function applyDocumentLang(locale: Locale): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
}

export function initLocaleSync(): Locale {
  const locale = getInitialLocale();
  applyDocumentLang(locale);
  return locale;
}

export function getMessages(locale: Locale): Messages {
  return DICTIONARIES[locale];
}

/** Interpolates `{slot}` placeholders in a localized string with React nodes. */
export function richText(
  template: string,
  slots: Record<string, ReactNode>,
): ReactNode[] {
  const parts = template.split(/(\{[a-zA-Z0-9_]+\})/g);
  return parts.map((part, idx) => {
    if (part.startsWith("{") && part.endsWith("}")) {
      const key = part.slice(1, -1);
      if (key in slots) {
        return <Fragment key={idx}>{slots[key]}</Fragment>;
      }
    }
    return part;
  });
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  m: Messages;
}

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  m: DICTIONARIES[DEFAULT_LOCALE],
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => getInitialLocale());

  useEffect(() => {
    applyDocumentLang(locale);
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    saveLocale(next);
    setLocaleState(next);
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, m: DICTIONARIES[locale] }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
