import { useEffect, useState, type FormEvent } from "react";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { Input } from "@cloudflare/kumo/components/input";
import { useI18n } from "../i18n";

interface PauseAccountDialogProps {
  accountName: string | null;
  submitting: boolean;
  onClose: () => void;
  onConfirm: (accountName: string, reason: string) => Promise<void>;
}

export function PauseAccountDialog({
  accountName,
  submitting,
  onClose,
  onConfirm,
}: PauseAccountDialogProps) {
  const { m } = useI18n();
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (accountName) {
      setReason("");
    }
  }, [accountName]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accountName || submitting) return;
    await onConfirm(accountName, reason.trim());
  }

  return (
    <Dialog.Root
      open={accountName !== null}
      onOpenChange={(open) => {
        if (!open && !submitting) {
          onClose();
        }
      }}
    >
      <Dialog size="base" className="max-w-[calc(100vw-2rem)] p-6">
        <div className="mb-3 grid gap-1">
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="min-w-0 text-lg font-semibold text-kumo-strong">
              {m.pauseDialog.title(accountName ?? "")}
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
            {m.pauseDialog.description}
          </Dialog.Description>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-5">
          <Input
            label={m.pauseDialog.reasonLabel}
            placeholder={m.pauseDialog.reasonPlaceholder}
            description={m.pauseDialog.reasonDesc}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={200}
            disabled={submitting}
            autoFocus
          />

          <div className="flex flex-wrap justify-end gap-2">
            <Dialog.Close
              render={(props) => (
                <Button
                  {...props}
                  type="button"
                  variant="secondary"
                  disabled={submitting}
                >
                  {m.common.cancel}
                </Button>
              )}
            />
            <Button type="submit" variant="primary" loading={submitting}>
              {m.pauseDialog.confirm}
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}
