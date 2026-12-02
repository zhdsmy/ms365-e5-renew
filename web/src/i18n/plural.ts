import type { Locale } from "./locales";

const pluralRulesCache = new Map<Locale, Intl.PluralRules>();

function getPluralRules(locale: Locale): Intl.PluralRules {
  let pr = pluralRulesCache.get(locale);
  if (!pr) {
    pr = new Intl.PluralRules(locale);
    pluralRulesCache.set(locale, pr);
  }
  return pr;
}

export interface PluralForms {
  one?: string;
  other: string;
}

/** Selects the plural form for count using Intl.PluralRules. */
export function plural(locale: Locale, count: number, forms: PluralForms): string {
  const cat = getPluralRules(locale).select(count);
  return (cat === "one" ? forms.one : undefined) ?? forms.other;
}
