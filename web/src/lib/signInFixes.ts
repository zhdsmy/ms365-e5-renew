import {
  DEFAULT_LOCALE,
  getMessages,
  type Locale,
  type Messages,
} from "../i18n";

/** A sign-in failure the service reports, and what to do about it. */
export interface SignInFix {
  /** The AADSTS codes this entry covers; empty for non-AADSTS failures. */
  codes: string[];
  /** Shown instead of the codes when there are none. */
  label?: string;
  reason: string;
  fix: string;
}

type FixEntryKey = keyof Messages["signInFixes"]["entries"];
type AadstsReasonKey = keyof Messages["signInFixes"]["reasons"];

interface SignInFixSpec {
  key: FixEntryKey;
  codes: string[];
  /** Shown in the troubleshooting table; false keeps fix-hint-only entries out of the long list. */
  inTable?: boolean;
}

const SIGN_IN_FIX_SPECS: readonly SignInFixSpec[] = [
  { key: "invalidCredentials", codes: ["AADSTS50126"] },
  { key: "userNotFound", codes: ["AADSTS50034"] },
  { key: "tenantNotFoundFromDomain", codes: ["AADSTS50059"] },
  { key: "passwordExpired", codes: ["AADSTS50055"] },
  { key: "mfaRequired", codes: ["AADSTS50076", "AADSTS50079"] },
  { key: "conditionalAccess", codes: ["AADSTS53003", "AADSTS50005"] },
  { key: "accountLockedOrDisabled", codes: ["AADSTS50053", "AADSTS50057"] },
  { key: "publicClientDisabled", codes: ["AADSTS7000218"] },
  { key: "consentRequired", codes: ["AADSTS65001"] },
  { key: "appOrTenantNotFound", codes: ["AADSTS700016", "AADSTS90002"] },
  { key: "appDisabled", codes: ["AADSTS7000112"], inTable: false },
  { key: "invalidClientSecret", codes: ["AADSTS7000215"] },
  { key: "clientSecretExpired", codes: ["AADSTS7000222"] },
  { key: "tooManyRequests", codes: ["AADSTS50196"] },
  { key: "subscriptionsForbidden", codes: [] },
];

function buildFix(spec: SignInFixSpec, locale: Locale): SignInFix {
  const entry = getMessages(locale).signInFixes.entries[spec.key];
  return {
    codes: spec.codes,
    label: "label" in entry ? entry.label : undefined,
    reason: entry.reason,
    fix: entry.fix,
  };
}

/** Troubleshooting table entries in the requested locale. */
export function getSignInFixes(locale: Locale = DEFAULT_LOCALE): SignInFix[] {
  return SIGN_IN_FIX_SPECS.filter((s) => s.inTable !== false).map((s) =>
    buildFix(s, locale),
  );
}

/** "AADSTS50076 / 50079": the first code in full, the rest by number. */
export function signInFixLabel(entry: SignInFix): string {
  if (entry.codes.length === 0) return entry.label ?? "";
  return entry.codes
    .map((code, i) => (i === 0 ? code : code.replace(/^AADSTS/, "")))
    .join(" / ");
}

/** The entry for the first known AADSTS code in text, or null. */
export function findSignInFix(
  text: string,
  locale: Locale = DEFAULT_LOCALE,
): SignInFix | null {
  for (const [code] of text.matchAll(/AADSTS\d+/g)) {
    const spec = SIGN_IN_FIX_SPECS.find((s) => s.codes.includes(code));
    if (spec) return buildFix(spec, locale);
  }
  return null;
}

/** Localized reason for a known AADSTS code, or null if unknown. */
export function getAadstsReason(
  code: string,
  locale: Locale = DEFAULT_LOCALE,
): string | null {
  const reasons = getMessages(locale).signInFixes.reasons;
  if (code in reasons) {
    return reasons[code as AadstsReasonKey];
  }
  return null;
}
