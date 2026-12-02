import { useEffect, useState } from "react";
import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { api, ApiError } from "../api/client";
import { useI18n } from "../i18n";
import { formatApiError } from "../i18n/errors";

interface DeleteAccountDialogProps {
  /** The account to delete; null closes the dialog. */
  accountName: string | null;
  onClose: () => void;
  onDeleted: (name: string) => void;
  onUnauthorized: (err: ApiError) => void;
}

export function DeleteAccountDialog({
  accountName,
  onClose,
  onDeleted,
  onUnauthorized,
}: DeleteAccountDialogProps) {
  const { locale, m } = useI18n();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (accountName) setError(null);
  }, [accountName]);

  async function handleDelete() {
    if (!accountName || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.deleteAccount(accountName);
      onDeleted(accountName);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized(err);
        return;
      }
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog.Root
      role="alertdialog"
      open={accountName !== null}
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
    >
      <Dialog size="base" className="max-w-[calc(100vw-2rem)] p-6">
        <div className="mb-5 grid gap-2">
          <Dialog.Title className="text-lg font-semibold text-kumo-strong">
            {m.deleteAccountDialog.title(accountName ?? "")}
          </Dialog.Title>
          <Dialog.Description className="text-sm text-wrap text-kumo-subtle">
            {m.deleteAccountDialog.description}
          </Dialog.Description>
          {error !== null && (
            <p role="alert" className="text-sm text-kumo-danger">
              {m.deleteAccountDialog.failed(formatApiError(error, locale))}
            </p>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Dialog.Close
            render={(props) => (
              <Button {...props} type="button" variant="secondary" disabled={submitting}>
                {m.common.cancel}
              </Button>
            )}
          />
          <Button
            variant="destructive"
            loading={submitting}
            onClick={() => void handleDelete()}
          >
            {m.common.delete}
          </Button>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
