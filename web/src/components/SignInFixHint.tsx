import { useI18n } from "../i18n";
import { findSignInFix } from "../lib/signInFixes";

/** What to do about the AADSTS code in text; nothing for unknown codes. */
export function SignInFixHint({ text }: { text: string }) {
  const { locale, m } = useI18n();
  const entry = findSignInFix(text, locale);
  if (!entry) return null;
  return <span className="block">{m.accountSaveError.fixPrefix(entry.fix)}</span>;
}
