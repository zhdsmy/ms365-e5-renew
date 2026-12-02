import { useState } from "react";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { Tabs } from "@cloudflare/kumo/components/tabs";
import type { ApiError } from "../api/client";
import { useI18n } from "../i18n";
import { GlobalNotifyCard } from "./NotifyCards";
import { RetentionCard } from "./RetentionCard";

type SettingsTab = "notify" | "retention";

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  onUnauthorized: (err: ApiError) => void;
}

/** Global settings, opened from the gear button. Asks before dropping unsaved edits. */
export function SettingsDialog({ open, onClose, onUnauthorized }: SettingsDialogProps) {
  const { m } = useI18n();
  const [tab, setTab] = useState<SettingsTab>("notify");
  const [notifyDirty, setNotifyDirty] = useState(false);
  const [retentionDirty, setRetentionDirty] = useState(false);
  const dirty = notifyDirty || retentionDirty;
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  function close() {
    setTab("notify");
    setNotifyDirty(false);
    setRetentionDirty(false);
    setConfirmingDiscard(false);
    onClose();
  }

  function tabLabel(label: string, unsaved: boolean) {
    return (
      <span className="inline-flex items-center gap-1.5">
        {label}
        {unsaved && (
          <>
            <span aria-hidden="true" className="size-1.5 rounded-full bg-kumo-brand" />
            <span className="sr-only">({m.settingsDialog.unsavedTitle})</span>
          </>
        )}
      </span>
    );
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        if (dirty) {
          // Show the tab that holds the edits next to the prompt.
          if (!(tab === "notify" ? notifyDirty : retentionDirty)) {
            setTab(notifyDirty ? "notify" : "retention");
          }
          setConfirmingDiscard(true);
        } else close();
      }}
    >
      <Dialog size="lg" className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Dialog.Title className="min-w-0 text-lg font-semibold text-kumo-strong">
            {m.settingsDialog.title}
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
              />
            )}
          />
        </div>

        <div className="grid gap-4">
          {confirmingDiscard && (
            <Banner
              variant="alert"
              title={m.settingsDialog.unsavedTitle}
              // The buttons sit under the text: Banner's action column does not
              // shrink and squeezed the text on narrow phones.
              description={
                <div className="grid gap-3">
                  <p>{m.settingsDialog.unsavedDesc}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setConfirmingDiscard(false)}>
                      {m.settingsDialog.keepEditing}
                    </Button>
                    <Button size="sm" variant="destructive" onClick={close}>
                      {m.settingsDialog.discardAndClose}
                    </Button>
                  </div>
                </div>
              }
            />
          )}
          <Tabs
            variant="segmented"
            tabs={[
              { value: "notify", label: tabLabel(m.settingsDialog.tabNotify, notifyDirty) },
              { value: "retention", label: tabLabel(m.settingsDialog.tabRetention, retentionDirty) },
            ]}
            value={tab}
            onValueChange={(value) => setTab(value as SettingsTab)}
          />
          {/* Both cards stay mounted so a draft survives switching tabs. */}
          <div hidden={tab !== "notify"}>
            <GlobalNotifyCard onUnauthorized={onUnauthorized} onDirtyChange={setNotifyDirty} />
          </div>
          <div hidden={tab !== "retention"}>
            <RetentionCard onUnauthorized={onUnauthorized} onDirtyChange={setRetentionDirty} />
          </div>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}
