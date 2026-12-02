/**
 * Field checks for the add-account form and the change-credentials dialog.
 * They follow the backend's validation in docs/api.md, so most mistakes show
 * up before the sign-in test.
 */
import type { AuthType } from "../api/types";
import { DEFAULT_LOCALE, getMessages, type Locale } from "../i18n";

export interface AccountDraft {
  name: string;
  auth: AuthType;
  username: string;
  clientId: string;
  tenant: string;
  /** The password or client secret as typed. */
  secret: string;
}

export type DraftField = "name" | "username" | "clientId" | "tenant" | "secret";
export type DraftIssues = Partial<Record<DraftField, string>>;

const ACCOUNT_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const GUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const TENANT_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,253}$/;
/** Personal Microsoft account domains; only work accounts can sign in. */
const PERSONAL_DOMAIN_RE = /^(?:outlook|hotmail|live|msn)\.[a-z.]+$/i;
const MAX_USERNAME_CHARS = 256;
const MAX_SECRET_BYTES = 1024;

export function emptyDraft(auth: AuthType = "password"): AccountDraft {
  return { name: "", auth, username: "", clientId: "", tenant: "", secret: "" };
}

/** Problems in the fields filled in so far; empty fields are not errors. */
export function checkDraft(
  draft: AccountDraft,
  existingNames: readonly string[],
  locale: Locale = DEFAULT_LOCALE,
): DraftIssues {
  const m = getMessages(locale).accountForm;
  const issues: DraftIssues = {};
  const name = draft.name.trim();
  const username = draft.username.trim();
  const clientId = draft.clientId.trim();
  const tenant = draft.tenant.trim();

  if (name && !ACCOUNT_NAME_RE.test(name)) {
    issues.name = m.nameInvalid;
  } else if (name && existingNames.includes(name)) {
    issues.name = m.nameDuplicate;
  }

  if (username && (!EMAIL_RE.test(username) || [...username].length > MAX_USERNAME_CHARS)) {
    issues.username = m.usernameInvalid;
  } else if (PERSONAL_DOMAIN_RE.test(username.split("@")[1] ?? "")) {
    issues.username = m.usernamePersonal;
  }

  if (clientId && !GUID_RE.test(clientId)) {
    issues.clientId = m.clientIdInvalid;
  }

  if (tenant && !TENANT_RE.test(tenant)) {
    issues.tenant = m.tenantInvalid;
  }

  if (draft.secret !== "" && draft.secret.trim() === "") {
    issues.secret = m.secretBlank;
  } else if (new TextEncoder().encode(draft.secret).length > MAX_SECRET_BYTES) {
    issues.secret = m.secretTooLong(MAX_SECRET_BYTES);
  }
  return issues;
}

/** Whether every field a new account needs is filled in and valid. */
export function draftComplete(draft: AccountDraft, issues: DraftIssues): boolean {
  return (
    Object.keys(issues).length === 0 &&
    draft.name.trim() !== "" &&
    draft.username.trim() !== "" &&
    draft.clientId.trim() !== "" &&
    draft.secret !== ""
  );
}
