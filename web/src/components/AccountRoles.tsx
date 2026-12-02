import type { ReactNode } from "react";
import { richText, useI18n } from "../i18n";

/** One of the three accounts of an E5 developer tenant. */
function AccountRole({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="font-semibold text-kumo-strong">{term}</dt>
      <dd className="text-kumo-default">{children}</dd>
    </div>
  );
}

interface AccountRolesProps {
  /** The masked sign-in name of the account being viewed, if any. */
  refreshUsername?: string;
  className?: string;
}

/**
 * The creator, admin and refresh accounts of an E5 developer tenant, which
 * are easy to mix up. Used by the subscriptions dialog and the guide.
 */
export function AccountRoles({ refreshUsername, className }: AccountRolesProps) {
  const { m } = useI18n();
  const r = m.accountRoles;

  return (
    <dl className={`grid gap-3 text-sm text-wrap ${className ?? ""}`}>
      <AccountRole term={r.creatorTerm}>{r.creatorDesc}</AccountRole>
      <AccountRole term={r.adminTerm}>{r.adminDesc}</AccountRole>
      <AccountRole term={r.refreshTerm}>
        {refreshUsername
          ? richText(r.refreshDescWithUser, {
              username: (
                <span className="font-mono break-words">{refreshUsername}</span>
              ),
            })
          : r.refreshDesc}
      </AccountRole>
    </dl>
  );
}
