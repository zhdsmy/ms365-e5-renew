import { useCallback, useEffect, useState } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { Input } from "@cloudflare/kumo/components/input";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { SkeletonLine } from "@cloudflare/kumo/components/loader";
import { useKumoToastManager } from "@cloudflare/kumo/components/toast";
import { ApiError, api } from "../api/client";
import type { Retention, RetentionResponse, RetentionUpdate } from "../api/types";
import { useI18n } from "../i18n";
import { formatApiError } from "../i18n/errors";

type Field = keyof Retention;
const FIELDS: readonly Field[] = ["rounds", "days"];

/** The typed value, or null when it is not a whole number in range. */
function parseField(text: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text.trim());
  return n >= min && n <= max ? n : null;
}

interface RetentionCardProps {
  onUnauthorized: (err: ApiError) => void;
  /** Called when the draft starts or stops differing from the saved values. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Rounds and daily counts the database keeps. Defaults and bounds come from the API. */
export function RetentionCard({ onUnauthorized, onDirtyChange }: RetentionCardProps) {
  const { locale, m } = useI18n();
  const toasts = useKumoToastManager();
  const [data, setData] = useState<RetentionResponse | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        setData(await api.getRetention(signal));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized(err);
          return;
        }
        setError(err);
      }
    },
    [onUnauthorized],
  );

  // Loaded once per mount; the settings dialog mounts it on every open.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function save(update: RetentionUpdate): Promise<boolean> {
    try {
      setData(await api.updateRetention(update));
      toasts.add({ variant: "success", title: m.retention.savedToast });
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized(err);
      } else {
        toasts.add({
          variant: "error",
          title: m.retention.saveFailed,
          description: formatApiError(err, locale),
        });
      }
      return false;
    }
  }

  return (
    <LayerCard>
      <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-kumo-strong">{m.retention.heading}</h2>
        <span className="text-xs text-kumo-subtle">{m.retention.subtitle}</span>
      </LayerCard.Secondary>
      <LayerCard.Primary className="grid gap-5">
        <p className="text-sm text-kumo-subtle">{m.retention.intro}</p>
        {data ? (
          <RetentionFields
            key={`${data.rounds}/${data.days}`}
            saved={data}
            onSave={save}
            onDirtyChange={onDirtyChange}
          />
        ) : error !== null ? (
          <Banner
            variant="error"
            icon={<WarningCircleIcon size={18} weight="fill" />}
            title={m.retention.cannotLoadTitle}
            description={formatApiError(error, locale, m.retention.loadFailed)}
            action={<Banner.Action onClick={() => void load()}>{m.common.retry}</Banner.Action>}
          />
        ) : (
          <div className="grid gap-3" aria-busy="true" aria-label={m.retention.loadingAria}>
            <SkeletonLine />
            <SkeletonLine />
          </div>
        )}
      </LayerCard.Primary>
    </LayerCard>
  );
}

interface RetentionFieldsProps {
  saved: RetentionResponse;
  onSave: (update: RetentionUpdate) => Promise<boolean>;
  onDirtyChange?: (dirty: boolean) => void;
}

function RetentionFields({ saved, onSave, onDirtyChange }: RetentionFieldsProps) {
  const { m } = useI18n();
  const [draft, setDraft] = useState<Record<Field, string>>(() => ({
    rounds: String(saved.rounds),
    days: String(saved.days),
  }));
  const [saving, setSaving] = useState(false);

  const parsed = {
    rounds: parseField(draft.rounds, saved.min.rounds, saved.max.rounds),
    days: parseField(draft.days, saved.min.days, saved.max.days),
  };
  const update: RetentionUpdate = {};
  for (const f of FIELDS) {
    if (draft[f].trim() !== String(saved[f])) update[f] = parsed[f];
  }
  const dirty = Object.keys(update).length > 0;
  const invalid = FIELDS.some((f) => parsed[f] === null);
  const lowers = FIELDS.some((f) => {
    const v = parsed[f];
    return v !== null && v < saved[f];
  });

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  // A remount after a save starts clean; tell the dialog when this unmounts.
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  async function handleSave() {
    setSaving(true);
    try {
      await onSave(update);
    } finally {
      setSaving(false);
    }
  }

  const labels: Record<Field, { label: string; desc: string }> = {
    rounds: {
      label: m.retention.roundsLabel,
      desc: m.retention.roundsDesc(saved.min.rounds, saved.max.rounds, saved.defaults.rounds),
    },
    days: {
      label: m.retention.daysLabel,
      desc: m.retention.daysDesc(saved.min.days, saved.max.days, saved.defaults.days),
    },
  };

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <Input
            key={f}
            label={labels[f].label}
            description={labels[f].desc}
            inputMode="numeric"
            autoComplete="off"
            value={draft[f]}
            disabled={saving}
            onChange={(e) => setDraft((d) => ({ ...d, [f]: e.target.value }))}
            error={
              parsed[f] === null
                ? { message: m.retention.outOfRange(saved.min[f], saved.max[f]), match: true as const }
                : undefined
            }
          />
        ))}
      </div>
      {dirty && lowers && !invalid && (
        <Banner
          variant="alert"
          title={m.retention.lowerWarningTitle}
          description={m.retention.lowerWarningDesc}
        />
      )}
      {/* Shown only while the draft differs, so the dialog has one Save button at rest. */}
      {dirty && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="ghost"
            disabled={saving}
            onClick={() => setDraft({ rounds: String(saved.rounds), days: String(saved.days) })}
          >
            {m.retention.discard}
          </Button>
          <Button
            variant="primary"
            loading={saving}
            disabled={invalid}
            onClick={() => void handleSave()}
          >
            {m.retention.save}
          </Button>
        </div>
      )}
    </>
  );
}
