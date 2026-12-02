import { useEffect, useRef, useState } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { XIcon } from "@phosphor-icons/react/dist/csr/X";
import { Badge } from "@cloudflare/kumo/components/badge";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button, LinkButton } from "@cloudflare/kumo/components/button";
import { Dialog } from "@cloudflare/kumo/components/dialog";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { SkeletonLine } from "@cloudflare/kumo/components/loader";
import { Switch } from "@cloudflare/kumo/components/switch";
import { useKumoToastManager } from "@cloudflare/kumo/components/toast";
import { api, ApiError } from "../api/client";
import type { Subscription, SubscriptionsResponse } from "../api/types";
import { useI18n } from "../i18n";
import { formatApiError, formatQueryErrorReason } from "../i18n/errors";
import { AccountRoles } from "./AccountRoles";
import {
  daysUntil,
  formatAbsoluteTime,
  formatCount,
  formatUtcDate,
} from "../lib/format";
import { getSubscriptionStatusBadge } from "../lib/state";

/** The Microsoft 365 Developer Program page that shows the E5 expiry. */
const DEVELOPER_PROFILE_URL =
  "https://developer.microsoft.com/en-us/microsoft-365/profile";

interface SubscriptionsCardProps {
  accountName: string;
  /** The account's masked sign-in name, shown as the refresh account. */
  username: string;
  /** Incremented by the manual refresh to load again. */
  reloadKey: number;
  nowMs: number;
  onUnauthorized: (err: ApiError) => void;
}

function DaysLeft({ iso, nowMs }: { iso: string; nowMs: number }) {
  const { locale, m } = useI18n();
  const days = daysUntil(iso, nowMs);
  const text =
    days > 0
      ? m.format.daysLeft(days, formatCount(days, locale))
      : days === 0
        ? m.format.today
        : m.format.daysPast(-days, formatCount(-days, locale));
  return (
    <span
      className={
        days <= 7
          ? "font-semibold text-kumo-danger"
          : "font-semibold text-kumo-strong"
      }
    >
      {text}
    </span>
  );
}

function SubscriptionRow({ sub, nowMs }: { sub: Subscription; nowMs: number }) {
  const { locale, m } = useI18n();
  const badge = getSubscriptionStatusBadge(sub.status, locale);
  const name =
    sub.sku === "DEVELOPERPACK_E5" ? m.subscriptions.skuDeveloperE5 : undefined;
  return (
    <div className="grid gap-3 border-t border-kumo-line pt-4 first:border-t-0 first:pt-0">
      <div className="grid min-w-0 gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-kumo-strong">
            {name ?? sub.sku}
          </span>
          <Badge variant={badge.variant}>{badge.label}</Badge>
          {sub.is_trial && <Badge variant="outline">{m.subscriptions.trialBadge}</Badge>}
        </div>
        {name && (
          <span className="font-mono text-xs text-kumo-subtle">{sub.sku}</span>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div className="grid content-start gap-1">
          <dt className="text-xs font-medium text-kumo-subtle">
            {badge.nextLabel}
          </dt>
          <dd className="grid gap-0.5 text-sm tabular-nums">
            {sub.next_lifecycle_at ? (
              <>
                <span className="text-kumo-default">
                  {formatUtcDate(sub.next_lifecycle_at, locale)}
                </span>
                <DaysLeft iso={sub.next_lifecycle_at} nowMs={nowMs} />
              </>
            ) : (
              <span className="text-kumo-subtle">{m.subscriptions.notProvided}</span>
            )}
          </dd>
        </div>
        <div className="grid content-start gap-1">
          <dt className="text-xs font-medium text-kumo-subtle">
            {m.subscriptions.licensesLabel}
          </dt>
          <dd className="text-sm tabular-nums text-kumo-default">
            {formatCount(sub.total_licenses, locale)}
          </dd>
        </div>
        <div className="grid content-start gap-1">
          <dt className="text-xs font-medium text-kumo-subtle">
            {m.subscriptions.createdLabel}
          </dt>
          <dd className="text-sm tabular-nums text-kumo-default">
            {sub.created_at ? formatUtcDate(sub.created_at, locale) : "—"}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function SubscriptionsCard({
  accountName,
  username,
  reloadKey,
  nowMs,
  onUnauthorized,
}: SubscriptionsCardProps) {
  const { locale, m } = useI18n();
  const toasts = useKumoToastManager();
  const [data, setData] = useState<SubscriptionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const loadRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadRef.current = controller;
    setLoading(true);
    api
      .getSubscriptions(accountName, controller.signal)
      .then((res) => {
        setData(res);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized(err);
          return;
        }
        setLoadError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [accountName, reloadKey, onUnauthorized]);

  async function handleToggle(enabled: boolean) {
    // The switch's own response wins over a load still in flight.
    loadRef.current?.abort();
    setSaving(true);
    try {
      setData(await api.setSubscriptions(accountName, enabled));
      setLoadError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized(err);
        return;
      }
      toasts.add({
        variant: "error",
        title: enabled
          ? m.subscriptions.enableFailedTitle
          : m.subscriptions.disableFailedTitle,
        description: formatApiError(err, locale),
      });
    } finally {
      setSaving(false);
      setLoading(false);
    }
  }

  const enabled = data?.enabled ?? false;
  const graphError = data?.error ?? null;
  const graphErrorReason = graphError
    ? formatQueryErrorReason(graphError, locale)
    : null;
  const s = m.subscriptions;

  return (
    <LayerCard>
      <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <h2 className="text-base font-semibold text-kumo-strong">{s.heading}</h2>
          <span className="text-xs text-kumo-subtle">
            {data?.checked_at
              ? s.checkedAt(
                  formatAbsoluteTime(data.checked_at, {
                    nowMs,
                    includeSeconds: false,
                    locale,
                  }),
                )
              : s.optionalDefaultOff}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Switch
            label={s.toggleLabel}
            checked={enabled}
            disabled={!data || saving}
            onCheckedChange={(checked) => void handleToggle(checked)}
          />
          <Button
            size="sm"
            variant="secondary"
            icon={<ArrowSquareOutIcon size={14} />}
            onClick={() => setConfirmOpen(true)}
          >
            {s.developerPortalBtn}
          </Button>
        </div>
      </LayerCard.Secondary>

      <LayerCard.Primary className="grid gap-4">
        {!data && loading && (
          <div className="grid gap-3" aria-busy="true" aria-label={s.loadingAria}>
            <SkeletonLine />
            <SkeletonLine />
          </div>
        )}

        {loadError !== null && (
          <Banner
            variant="error"
            icon={<WarningCircleIcon size={20} weight="fill" />}
            title={s.loadFailedTitle}
            description={formatApiError(loadError, locale)}
          />
        )}

        {data && !enabled && (
          <p className="text-sm text-kumo-default">{s.disabledDesc}</p>
        )}

        {graphError && graphErrorReason && (
          <Banner
            variant="error"
            icon={<WarningCircleIcon size={20} weight="fill" />}
            title={s.cannotReadTitle}
            description={
              graphErrorReason.includes(graphError.code) ? (
                graphErrorReason
              ) : (
                <span>
                  {graphErrorReason} (<code className="font-mono">{graphError.code}</code>)
                </span>
              )
            }
          />
        )}

        {enabled && !graphError && data?.subscriptions.length === 0 && (
          <span className="text-sm text-kumo-subtle">{s.noSubscriptions}</span>
        )}

        {data?.subscriptions.map((sub, i) => (
          <SubscriptionRow key={`${sub.sku}-${i}`} sub={sub} nowMs={nowMs} />
        ))}

        <p className="text-xs text-kumo-subtle">{s.disclaimer}</p>
      </LayerCard.Primary>

      <Dialog.Root open={confirmOpen} onOpenChange={setConfirmOpen}>
        <Dialog size="lg" className="max-w-[calc(100vw-2rem)] p-6">
          <div className="mb-5 grid gap-1">
            <div className="flex items-center justify-between gap-3">
              <Dialog.Title className="min-w-0 text-lg font-semibold text-kumo-strong">
                {s.dialogTitle}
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
            <Dialog.Description className="text-sm text-wrap text-kumo-subtle">
              {s.dialogDesc}
            </Dialog.Description>
          </div>
          <AccountRoles refreshUsername={username} className="mb-3" />
          <p className="mb-5 text-sm text-kumo-subtle">{s.dialogConfirmNote}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Dialog.Close
              render={(props) => (
                <Button {...props} type="button" variant="secondary">
                  {m.common.cancel}
                </Button>
              )}
            />
            <LinkButton
              variant="primary"
              href={DEVELOPER_PROFILE_URL}
              external
              icon={<ArrowSquareOutIcon size={14} />}
              onClick={() => setConfirmOpen(false)}
            >
              {s.dialogConfirmBtn}
            </LinkButton>
          </div>
        </Dialog>
      </Dialog.Root>
    </LayerCard>
  );
}
