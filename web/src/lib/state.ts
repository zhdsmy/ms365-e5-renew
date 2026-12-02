import type { BadgeVariant } from "@cloudflare/kumo/components/badge";
import type {
  AccountState,
  AuthType,
  HttpMethod,
  Outcome,
  SubscriptionStatus,
} from "../api/types";
import { DEFAULT_LOCALE, getMessages, type Locale } from "../i18n";

export interface AccountStateBadgeSpec {
  label: string;
  variant: Extract<BadgeVariant, "success" | "info" | "warning">;
  appearance: "dot" | "filled";
}

export interface OutcomeBadgeSpec {
  label: string;
  variant: Extract<BadgeVariant, "success" | "error" | "warning">;
}

export function getAccountStateBadge(
  state: AccountState,
  locale: Locale = DEFAULT_LOCALE,
): AccountStateBadgeSpec {
  const labels = getMessages(locale).state.accountState;
  switch (state) {
    case "idle":
      return { label: labels.idle, variant: "success", appearance: "dot" };
    case "running":
      return { label: labels.running, variant: "info", appearance: "filled" };
    case "paused":
      return { label: labels.paused, variant: "warning", appearance: "dot" };
  }
}

export function getOutcomeBadge(
  outcome: Outcome,
  locale: Locale = DEFAULT_LOCALE,
): OutcomeBadgeSpec {
  const labels = getMessages(locale).state.outcome;
  switch (outcome) {
    case "ok":
      return { label: labels.ok, variant: "success" };
    case "rejected":
      return { label: labels.rejected, variant: "error" };
    case "transient":
      return { label: labels.transient, variant: "warning" };
  }
}

export interface SubscriptionStatusBadgeSpec {
  label: string;
  variant: Extract<BadgeVariant, "success" | "warning" | "error" | "neutral">;
  /** What next_lifecycle_at means in this status. */
  nextLabel: string;
}

export function getSubscriptionStatusBadge(
  status: SubscriptionStatus,
  locale: Locale = DEFAULT_LOCALE,
): SubscriptionStatusBadgeSpec {
  const st = getMessages(locale).state.subscriptionStatus;
  switch (status) {
    case "Enabled":
      return { ...st.Enabled, variant: "success" };
    case "Warning":
      return { ...st.Warning, variant: "warning" };
    case "Suspended":
      return { ...st.Suspended, variant: "error" };
    case "LockedOut":
      return { ...st.LockedOut, variant: "error" };
    case "Deleted":
      return { ...st.Deleted, variant: "neutral" };
    default:
      return { label: status, variant: "neutral", nextLabel: st.nextChangeDefault };
  }
}

export function getAuthLabel(
  auth: AuthType,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return getMessages(locale).state.auth[auth];
}

export function getMethodBadgeVariant(
  method: HttpMethod,
): Extract<BadgeVariant, "neutral" | "info"> {
  return method === "PUT" ? "info" : "neutral";
}

export function canRunAccount(state: AccountState): boolean {
  return state === "idle";
}
