import { useEffect, useMemo, useState, type FormEvent } from "react";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { Input } from "@cloudflare/kumo/components/input";
import { api, ApiError } from "../api/client";
import type { AccountSummary, AccountUpdate } from "../api/types";
import { useI18n } from "../i18n";
import { checkDraft, emptyDraft, type AccountDraft } from "../lib/accountForm";
import { AccountSaveError } from "./AccountSaveError";
import { InsecurePageBanner } from "./InsecurePageBanner";

interface EditAccountDialogProps {
  /** The account to change; null closes the dialog. */
  account: AccountSummary | null;
  onClose: () => void;
  onSaved: (account: AccountSummary) => void;
  onUnauthorized: (err: ApiError) => void;
}

/** Changes the sign-in details of an account. Empty fields keep the stored value. */
export function EditAccountDialog({
  account,
  onClose,
  onSaved,
  onUnauthorized,
}: EditAccountDialogProps) {
  const { locale, m } = useI18n();
  const [draft, setDraft] = useState<AccountDraft>(() => emptyDraft());
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<Error | null>(null);

  // Reset when the dialog opens. account is a new object after every poll,
  // so depend on its name and sign-in mode only.
  const name = account?.name ?? null;
  const auth = account?.auth ?? "password";
  useEffect(() => {
    if (name !== null) {
      setDraft({ ...emptyDraft(auth), name });
      setSaveError(null);
    }
  }, [name, auth]);

  const issues = useMemo(() => checkDraft(draft, [], locale), [draft, locale]);
  const update: AccountUpdate = {};
  if (draft.username.trim()) update.username = draft.username.trim();
  if (draft.clientId.trim()) update.client_id = draft.clientId.trim();
  if (draft.tenant.trim()) update.tenant = draft.tenant.trim();
  const changed = Object.keys(update).length > 0 || draft.secret !== "";
  const ready = changed && Object.keys(issues).length === 0;
  const isPassword = draft.auth === "password";

  function set<K extends keyof AccountDraft>(key: K, value: AccountDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function fieldError(message: string | undefined) {
    return message ? { message, match: true as const } : undefined;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || !ready || submitting) return;
    setSubmitting(true);
    setSaveError(null);
    try {
      const saved = await api.updateAccount(
        account.name,
        update,
        draft.secret === "" ? undefined : draft.secret,
      );
      onSaved(saved);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized(err);
        return;
      }
      setSaveError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSubmitting(false);
    }
  }

  const d = m.editAccountDialog;
  const common = {
    disabled: submitting,
    placeholder: d.unchangedPlaceholder,
    autoComplete: "off",
    spellCheck: false,
    passwordManagerIgnore: true,
  } as const;

  return (
    <Dialog.Root
      open={account !== null}
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
    >
      <Dialog size="lg" className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto p-6">
        <div className="mb-3 grid gap-1">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="min-w-0 text-lg font-semibold text-kumo-strong">
              {d.title(account?.name ?? "")}
            </Dialog.Title>
            <Dialog.Close
              render={(props) => (
                <Button
                  {...props}
                  variant="ghost"
                  size="sm"
                  shape="square"
                  icon={<XIcon size={16} />}
                  aria-label={m.common.closeDialog}
                  disabled={submitting}
                />
              )}
            />
          </div>
          <Dialog.Description className="text-sm text-wrap text-kumo-subtle">
            {d.description}
          </Dialog.Description>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              {...common}
              label={isPassword ? d.usernamePasswordLabel : d.usernameAppLabel}
              value={draft.username}
              onChange={(e) => set("username", e.target.value)}
              error={fieldError(issues.username)}
            />
            <Input
              {...common}
              label={d.clientIdLabel}
              value={draft.clientId}
              onChange={(e) => set("clientId", e.target.value)}
              error={fieldError(issues.clientId)}
            />
            <Input
              {...common}
              label={d.tenantLabel}
              value={draft.tenant}
              onChange={(e) => set("tenant", e.target.value)}
              description={d.tenantDesc}
              error={fieldError(issues.tenant)}
            />
            <Input
              {...common}
              type="password"
              autoComplete="new-password"
              label={isPassword ? d.secretPasswordLabel : d.secretAppLabel}
              value={draft.secret}
              onChange={(e) => set("secret", e.target.value)}
              description={isPassword ? d.secretPasswordDesc : d.secretAppDesc}
              error={fieldError(issues.secret)}
            />
          </div>

          <InsecurePageBanner />
          {saveError && <AccountSaveError error={saveError} />}

          <div className="flex flex-wrap justify-end gap-2">
            <Dialog.Close
              render={(props) => (
                <Button {...props} type="button" variant="secondary" disabled={submitting}>
                  {m.common.cancel}
                </Button>
              )}
            />
            <Button type="submit" variant="primary" disabled={!ready} loading={submitting}>
              {d.submit}
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}
