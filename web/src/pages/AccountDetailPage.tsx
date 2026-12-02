import { useMemo, useState } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { ArrowsDownUpIcon } from "@phosphor-icons/react/dist/csr/ArrowsDownUp";
import { CaretDownIcon } from "@phosphor-icons/react/dist/csr/CaretDown";
import { CaretUpIcon } from "@phosphor-icons/react/dist/csr/CaretUp";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Badge } from "@cloudflare/kumo/components/badge";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { Empty } from "@cloudflare/kumo/components/empty";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { SkeletonLine } from "@cloudflare/kumo/components/loader";
import { Surface } from "@cloudflare/kumo/components/surface";
import { Table } from "@cloudflare/kumo/components/table";
import { Tabs } from "@cloudflare/kumo/components/tabs";
import type { ApiError } from "../api/client";
import type {
  AccountDetailResponse,
  EndpointStat,
  Result,
  RoundSummary,
} from "../api/types";
import { AccountNotifyCard } from "../components/NotifyCards";
import { PageCrumbs } from "../components/PageCrumbs";
import { SignInFixHint } from "../components/SignInFixHint";
import { SubscriptionsCard } from "../components/SubscriptionsCard";
import { TimeDisplay } from "../components/TimeDisplay";
import { useI18n } from "../i18n";
import {
  formatApiError,
  formatPauseReason,
  formatTokenErrorReason,
} from "../i18n/errors";
import {
  formatCount,
  formatDurationMs,
  formatRoundDuration,
  formatEndpointId,
  getEndpointFailureCount,
} from "../lib/format";
import { navigateHash } from "../lib/router";
import {
  canRunAccount,
  getAccountStateBadge,
  getAuthLabel,
  getMethodBadgeVariant,
  getOutcomeBadge,
} from "../lib/state";

type DetailTab = "last_round" | "recent_rounds" | "endpoint_stats";
type SortField = "endpoint" | "calls" | "failures" | "avg_ms";
type SortDir = "asc" | "desc";

interface AccountDetailPageProps {
  accountName: string;
  detail: AccountDetailResponse | null;
  loading: boolean;
  error: unknown;
  nowMs: number;
  busy: boolean;
  onRetry: () => void;
  onRun: (name: string) => void;
  onPauseRequest: (name: string) => void;
  onResume: (name: string) => void;
  onEditRequest: (name: string) => void;
  onDeleteRequest: (name: string) => void;
  /** Incremented by the manual refresh to reload the subscriptions and notification cards. */
  reloadKey: number;
  onUnauthorized: (err: ApiError) => void;
  onOpenSettings: () => void;
}

function sortEndpointStats(
  stats: EndpointStat[],
  field: SortField,
  dir: SortDir,
): EndpointStat[] {
  const factor = dir === "asc" ? 1 : -1;
  return [...stats].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case "endpoint":
        cmp = a.endpoint - b.endpoint;
        break;
      case "calls":
        cmp = a.calls - b.calls;
        break;
      case "failures":
        cmp = getEndpointFailureCount(a) - getEndpointFailureCount(b);
        break;
      case "avg_ms":
        cmp = a.avg_ms - b.avg_ms;
        break;
    }
    if (cmp !== 0) return cmp * factor;
    return a.endpoint - b.endpoint;
  });
}

function LastRoundResultsView({ results }: { results: Result[] }) {
  const { locale, m } = useI18n();
  const d = m.accountDetail;

  return (
    <>
      {/* Table on tablet & desktop (>= 768px) */}
      <LayerCard className="hidden overflow-x-auto p-0 md:block">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.Head className="whitespace-nowrap">{d.colEndpoint}</Table.Head>
              <Table.Head className="whitespace-nowrap">{d.colPermission}</Table.Head>
              <Table.Head className="whitespace-nowrap">{d.colMethod}</Table.Head>
              <Table.Head className="whitespace-nowrap">{d.colStatusCode}</Table.Head>
              <Table.Head className="whitespace-nowrap">{d.colOutcome}</Table.Head>
              <Table.Head className="whitespace-nowrap">{d.colErrorCode}</Table.Head>
              <Table.Head className="whitespace-nowrap text-right">{d.colDuration}</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {results.map((item, idx) => {
              const outcome = getOutcomeBadge(item.outcome, locale);
              return (
                <Table.Row key={`${item.endpoint}-${idx}`}>
                  <Table.Cell className="whitespace-nowrap font-mono text-xs text-kumo-strong tabular-nums">
                    {formatEndpointId(item.endpoint)}
                  </Table.Cell>
                  <Table.Cell className="break-all font-mono text-xs text-kumo-subtle">
                    {item.permission}
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    <Badge variant={getMethodBadgeVariant(item.method)}>
                      {item.method}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap font-mono text-xs tabular-nums">
                    {item.status === 0 ? "—" : item.status}
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    <Badge variant={outcome.variant}>{outcome.label}</Badge>
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap font-mono text-xs text-kumo-subtle">
                    {item.code || "—"}
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap text-right font-mono text-xs tabular-nums">
                    {formatDurationMs(item.elapsed_ms, locale)}
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table>
      </LayerCard>

      {/* Stacked list on narrow screens (< 768px) */}
      <LayerCard className="divide-y divide-kumo-hairline p-0 md:hidden">
        {results.map((item, idx) => {
          const outcome = getOutcomeBadge(item.outcome, locale);
          return (
            <div
              key={`${item.endpoint}-${idx}`}
              className="grid gap-2 p-3.5"
            >
              <div className="break-all font-mono text-xs">
                <span className="font-medium text-kumo-strong">
                  {formatEndpointId(item.endpoint)}
                </span>
                <span className="text-kumo-subtle"> · {item.permission}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={outcome.variant}>{outcome.label}</Badge>
                <Badge variant={getMethodBadgeVariant(item.method)}>
                  {item.method}
                </Badge>
                <span className="font-mono text-xs text-kumo-subtle tabular-nums">
                  HTTP {item.status === 0 ? "—" : item.status}
                </span>
                <span className="ml-auto font-mono text-xs text-kumo-subtle tabular-nums">
                  {formatDurationMs(item.elapsed_ms, locale)}
                </span>
              </div>
              {item.code && (
                <div className="font-mono text-xs text-kumo-danger">
                  {d.mobileErrorCode(item.code)}
                </div>
              )}
            </div>
          );
        })}
      </LayerCard>
    </>
  );
}

function RecentRoundsView({
  rounds,
  nowMs,
}: {
  rounds: RoundSummary[];
  nowMs: number;
}) {
  const { locale, m } = useI18n();
  const d = m.accountDetail;

  if (rounds.length === 0) {
    return (
      <Surface className="rounded-lg p-6">
        <Empty
          size="sm"
          icon={<ClockIcon size={36} className="text-kumo-inactive" />}
          title={d.emptyRecentTitle}
          description={d.emptyRecentDesc}
        />
      </Surface>
    );
  }

  return (
    <>
      <LayerCard className="hidden overflow-x-auto p-0 md:block">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.Head>{d.colRound}</Table.Head>
              <Table.Head>{d.colStartedAt}</Table.Head>
              <Table.Head>{d.colDuration}</Table.Head>
              <Table.Head className="text-right">{d.colTotalRequests}</Table.Head>
              <Table.Head className="text-right">{d.colSucceeded}</Table.Head>
              <Table.Head className="text-right">{d.colRejected}</Table.Head>
              <Table.Head className="text-right">{d.colTransient}</Table.Head>
              <Table.Head>{d.colStatus}</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rounds.map((r) => (
              <Table.Row key={r.id}>
                <Table.Cell className="font-mono text-xs font-medium text-kumo-strong tabular-nums">
                  #{r.id}
                </Table.Cell>
                <Table.Cell>
                  <TimeDisplay
                    iso={r.started_at}
                    nowMs={nowMs}
                    layout="inline"
                  />
                </Table.Cell>
                <Table.Cell className="font-mono text-xs tabular-nums">
                  {formatRoundDuration(r.started_at, r.finished_at, locale)}
                </Table.Cell>
                <Table.Cell className="text-right tabular-nums">
                  {formatCount(r.requests, locale)}
                </Table.Cell>
                <Table.Cell className="text-right font-medium text-kumo-success tabular-nums">
                  {formatCount(r.ok, locale)}
                </Table.Cell>
                <Table.Cell
                  className={`text-right tabular-nums ${
                    r.rejected > 0
                      ? "font-medium text-kumo-danger"
                      : "text-kumo-subtle"
                  }`}
                >
                  {formatCount(r.rejected, locale)}
                </Table.Cell>
                <Table.Cell
                  className={`text-right tabular-nums ${
                    r.transient > 0
                      ? "font-medium text-kumo-warning"
                      : "text-kumo-subtle"
                  }`}
                >
                  {formatCount(r.transient, locale)}
                </Table.Cell>
                <Table.Cell>
                  {r.token_error ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="error">{d.badgeTokenFailed}</Badge>
                      <span className="font-mono text-xs text-kumo-danger">
                        {r.token_error.code}
                      </span>
                      <span className="text-xs text-kumo-subtle">
                        {formatTokenErrorReason(r.token_error, locale)}
                      </span>
                    </div>
                  ) : r.rejected > 0 ? (
                    <Badge variant="error">{d.badgeHasRejected}</Badge>
                  ) : r.transient > 0 ? (
                    <Badge variant="warning">{d.badgePartialTransient}</Badge>
                  ) : (
                    <Badge variant="success">{d.badgeAllOk}</Badge>
                  )}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      </LayerCard>

      <LayerCard className="divide-y divide-kumo-hairline p-0 md:hidden">
        {rounds.map((r) => (
          <div key={r.id} className="grid gap-2 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold text-kumo-strong tabular-nums">
                  #{r.id}
                </span>
                {r.token_error ? (
                  <Badge variant="error">{d.badgeTokenFailed}</Badge>
                ) : r.rejected > 0 ? (
                  <Badge variant="error">{d.badgeHasRejected}</Badge>
                ) : r.transient > 0 ? (
                  <Badge variant="warning">{d.badgePartialTransient}</Badge>
                ) : (
                  <Badge variant="success">{d.badgeAllOk}</Badge>
                )}
              </div>
              <span className="font-mono text-xs text-kumo-subtle tabular-nums">
                {d.mobileDuration(
                  formatRoundDuration(r.started_at, r.finished_at, locale),
                )}
              </span>
            </div>

            <div className="text-xs text-kumo-subtle">
              <TimeDisplay iso={r.started_at} nowMs={nowMs} layout="inline" />
            </div>

            {r.token_error ? (
              <div className="text-xs text-kumo-danger">
                <span className="font-mono">{r.token_error.code}</span> ·{" "}
                {formatTokenErrorReason(r.token_error, locale)}
              </div>
            ) : (
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
                <span>{d.mobileRequests(formatCount(r.requests, locale))}</span>
                <span className="text-kumo-success">
                  {d.mobileSucceeded(formatCount(r.ok, locale))}
                </span>
                <span
                  className={
                    r.rejected > 0 ? "text-kumo-danger" : "text-kumo-subtle"
                  }
                >
                  {m.counters.rejectedShort(formatCount(r.rejected, locale))}
                </span>
                <span
                  className={
                    r.transient > 0 ? "text-kumo-warning" : "text-kumo-subtle"
                  }
                >
                  {m.counters.transientShort(formatCount(r.transient, locale))}
                </span>
              </div>
            )}
          </div>
        ))}
      </LayerCard>
    </>
  );
}

function EndpointStatsView({
  stats,
  nowMs,
}: {
  stats: EndpointStat[];
  nowMs: number;
}) {
  const { locale, m } = useI18n();
  const d = m.accountDetail;
  const [sortField, setSortField] = useState<SortField>("calls");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const sorted = useMemo(
    () => sortEndpointStats(stats, sortField, sortDir),
    [stats, sortField, sortDir],
  );

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "endpoint" ? "asc" : "desc");
    }
  }

  function renderSortIcon(field: SortField) {
    if (sortField !== field) {
      return <ArrowsDownUpIcon size={13} className="text-kumo-subtle" />;
    }
    return sortDir === "asc" ? (
      <CaretUpIcon size={13} className="text-kumo-strong" />
    ) : (
      <CaretDownIcon size={13} className="text-kumo-strong" />
    );
  }

  function ariaSort(field: SortField): "ascending" | "descending" | "none" {
    if (sortField !== field) return "none";
    return sortDir === "asc" ? "ascending" : "descending";
  }

  if (stats.length === 0) {
    return (
      <Surface className="rounded-lg p-6">
        <Empty
          size="sm"
          icon={<ClockIcon size={36} className="text-kumo-inactive" />}
          title={d.emptyEndpointsTitle}
          description={d.emptyEndpointsDesc}
        />
      </Surface>
    );
  }

  const sortOptions: Array<{ field: SortField; label: string }> = [
    { field: "calls", label: d.sortCalls },
    { field: "failures", label: d.sortFailures },
    { field: "avg_ms", label: d.sortAvgMs },
    { field: "endpoint", label: d.sortEndpoint },
  ];

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-kumo-subtle">{d.sortLabel}</span>
        {sortOptions.map((opt) => {
          const active = sortField === opt.field;
          return (
            <Button
              key={opt.field}
              size="xs"
              variant={active ? "primary" : "secondary"}
              onClick={() => toggleSort(opt.field)}
            >
              <span>{opt.label}</span>
              {active && (
                <span className="ml-0.5">
                  {sortDir === "asc" ? "↑" : "↓"}
                </span>
              )}
            </Button>
          );
        })}
      </div>

      <LayerCard className="hidden overflow-x-auto p-0 md:block">
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.Head aria-sort={ariaSort("endpoint")}>
                <button
                  type="button"
                  onClick={() => toggleSort("endpoint")}
                  className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-medium text-inherit"
                >
                  {d.sortEndpoint}
                  {renderSortIcon("endpoint")}
                </button>
              </Table.Head>
              <Table.Head>{d.colPermission}</Table.Head>
              <Table.Head>{d.colMethod}</Table.Head>
              <Table.Head className="text-right" aria-sort={ariaSort("calls")}>
                <button
                  type="button"
                  onClick={() => toggleSort("calls")}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-inherit"
                >
                  {d.sortCalls}
                  {renderSortIcon("calls")}
                </button>
              </Table.Head>
              <Table.Head className="text-right">{d.colSucceeded}</Table.Head>
              <Table.Head
                className="text-right"
                aria-sort={ariaSort("failures")}
              >
                <button
                  type="button"
                  onClick={() => toggleSort("failures")}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-inherit"
                >
                  {d.sortFailures}
                  {renderSortIcon("failures")}
                </button>
              </Table.Head>
              <Table.Head className="text-right" aria-sort={ariaSort("avg_ms")}>
                <button
                  type="button"
                  onClick={() => toggleSort("avg_ms")}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-inherit"
                >
                  {d.sortAvgMs}
                  {renderSortIcon("avg_ms")}
                </button>
              </Table.Head>
              <Table.Head>{d.colLastStatus}</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {sorted.map((stat) => {
              const failures = getEndpointFailureCount(stat);
              return (
                <Table.Row key={stat.endpoint}>
                  <Table.Cell className="whitespace-nowrap font-mono text-xs text-kumo-strong tabular-nums">
                    {formatEndpointId(stat.endpoint)}
                  </Table.Cell>
                  <Table.Cell className="break-all font-mono text-xs text-kumo-subtle">
                    {stat.permission}
                  </Table.Cell>
                  <Table.Cell>
                    <Badge variant={getMethodBadgeVariant(stat.method)}>
                      {stat.method}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell className="text-right tabular-nums">
                    {formatCount(stat.calls, locale)}
                  </Table.Cell>
                  <Table.Cell className="text-right text-kumo-success tabular-nums">
                    {formatCount(stat.ok, locale)}
                  </Table.Cell>
                  <Table.Cell className="text-right tabular-nums">
                    {failures === 0 ? (
                      <span className="text-kumo-subtle">0</span>
                    ) : (
                      <span
                        className={
                          stat.rejected > 0
                            ? "font-medium text-kumo-danger"
                            : "font-medium text-kumo-warning"
                        }
                        title={d.failureTitle(stat.rejected, stat.transient)}
                      >
                        {formatCount(failures, locale)}
                      </span>
                    )}
                  </Table.Cell>
                  <Table.Cell className="text-right font-mono text-xs tabular-nums">
                    {formatDurationMs(stat.avg_ms, locale)}
                  </Table.Cell>
                  <Table.Cell>
                    <div className="grid gap-0.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono">
                        <span>
                          {stat.last_status === 0 ? "—" : stat.last_status}
                        </span>
                        {stat.last_code && (
                          <span className="text-kumo-danger">
                            {stat.last_code}
                          </span>
                        )}
                      </div>
                      {stat.last_at && (
                        <TimeDisplay
                          iso={stat.last_at}
                          nowMs={nowMs}
                          layout="inline"
                          includeSeconds={false}
                        />
                      )}
                    </div>
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table>
      </LayerCard>

      <LayerCard className="divide-y divide-kumo-hairline p-0 md:hidden">
        {sorted.map((stat) => {
          const failures = getEndpointFailureCount(stat);
          return (
            <div
              key={stat.endpoint}
              className="grid gap-2 p-3.5"
            >
              <div className="break-all font-mono text-xs">
                <span className="font-medium text-kumo-strong">
                  {formatEndpointId(stat.endpoint)}
                </span>
                <span className="text-kumo-subtle"> · {stat.permission}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={getMethodBadgeVariant(stat.method)}>
                  {stat.method}
                </Badge>
                <span className="ml-auto font-mono text-xs text-kumo-subtle tabular-nums">
                  {d.mobileAvgDuration(formatDurationMs(stat.avg_ms, locale))}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums">
                <span>{d.mobileCalls(formatCount(stat.calls, locale))}</span>
                <span className="text-kumo-success">
                  {d.mobileSucceeded(formatCount(stat.ok, locale))}
                </span>
                <span
                  className={
                    failures === 0
                      ? "text-kumo-subtle"
                      : stat.rejected > 0
                        ? "font-medium text-kumo-danger"
                        : "font-medium text-kumo-warning"
                  }
                >
                  {d.mobileFailures(formatCount(failures, locale))}
                </span>
                <span className="font-mono text-kumo-subtle">
                  HTTP {stat.last_status === 0 ? "—" : stat.last_status}
                  {stat.last_code ? ` (${stat.last_code})` : ""}
                </span>
              </div>
            </div>
          );
        })}
      </LayerCard>
    </div>
  );
}

export function AccountDetailPage({
  accountName,
  detail,
  loading,
  error,
  nowMs,
  busy,
  onRetry,
  onRun,
  onPauseRequest,
  onResume,
  onEditRequest,
  onDeleteRequest,
  reloadKey,
  onUnauthorized,
  onOpenSettings,
}: AccountDetailPageProps) {
  const { locale, m } = useI18n();
  const d = m.accountDetail;
  const o = m.overview;
  const [tab, setTab] = useState<DetailTab>("last_round");

  if (!detail && loading) {
    return (
      <div className="grid gap-5" aria-busy="true" aria-label={d.loadingAria}>
        <Surface className="grid gap-3 rounded-lg p-5">
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonLine />
        </Surface>
        <Surface className="grid gap-3 rounded-lg p-5">
          <SkeletonLine />
          <SkeletonLine />
        </Surface>
      </div>
    );
  }

  if (!detail && error !== null) {
    return (
      <div className="grid gap-4">
        <PageCrumbs current={accountName} />
        <Surface className="rounded-lg p-6">
          <Empty
            icon={<WarningCircleIcon size={44} className="text-kumo-danger" />}
            title={d.loadErrorTitle}
            description={formatApiError(error, locale, m.app.loadAccountFailed)}
            contents={
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  variant="secondary"
                  icon={<ArrowLeftIcon size={15} />}
                  onClick={() => navigateHash("#/")}
                >
                  {d.backToOverview}
                </Button>
                <Button variant="primary" onClick={onRetry}>
                  {m.common.retry}
                </Button>
              </div>
            }
          />
        </Surface>
      </div>
    );
  }

  if (!detail) return null;

  const { account, last_round, recent_rounds, endpoint_stats } = detail;
  const stateBadge = getAccountStateBadge(account.state, locale);
  const runnable = canRunAccount(account.state);
  const pauseReason = account.pause
    ? formatPauseReason(account.pause, locale)
    : null;

  const mobileTabClass =
    "h-auto border-b-2 border-transparent py-1.5 text-sm rounded-none aria-selected:border-kumo-brand sm:h-auto sm:border-b-0 sm:py-3 sm:text-base sm:rounded";

  const tabItems: Array<{ value: DetailTab; label: string; className: string }> = [
    {
      value: "last_round",
      label: d.tabLastRound(last_round?.results.length ?? 0),
      className: mobileTabClass,
    },
    {
      value: "recent_rounds",
      label: d.tabRecentRounds(recent_rounds.length),
      className: mobileTabClass,
    },
    {
      value: "endpoint_stats",
      label: d.tabEndpointStats(endpoint_stats.length),
      className: mobileTabClass,
    },
  ];

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      <PageCrumbs current={account.name} />

      {account.pause && pauseReason && (
        <Banner
          variant={account.pause.code === "manual" ? "alert" : "error"}
          icon={
            account.pause.code === "manual" ? (
              <WarningIcon size={20} weight="fill" />
            ) : (
              <WarningCircleIcon size={20} weight="fill" />
            )
          }
          title={d.pausedBannerTitle(pauseReason)}
          description={
            <div className="mt-1 grid gap-1 text-xs">
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span className="inline-flex flex-wrap items-baseline gap-1">
                  <span>{d.errorCodeLabel}</span>
                  <code className="font-mono">{account.pause.code}</code>
                </span>
                <span className="inline-flex flex-wrap items-baseline gap-1">
                  <span>{d.pausedSinceLabel}</span>
                  <TimeDisplay
                    iso={account.pause.since}
                    nowMs={nowMs}
                    layout="inline"
                  />
                </span>
                <span className="inline-flex flex-wrap items-baseline gap-1">
                  <span>{d.autoResumeLabel}</span>
                  <TimeDisplay
                    iso={account.pause.auto_resume_at}
                    nowMs={nowMs}
                    layout="inline"
                    emptyLabel={d.manualNoAutoResume}
                  />
                </span>
              </div>
              <SignInFixHint text={account.pause.code} />
            </div>
          }
          action={
            <Banner.Action
              disabled={busy}
              onClick={() => onResume(account.name)}
            >
              {d.resumeNow}
            </Banner.Action>
          }
        />
      )}

      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold text-kumo-strong">
                {account.name}
              </h1>
              <Badge
                appearance={stateBadge.appearance}
                variant={stateBadge.variant}
              >
                {stateBadge.label}
              </Badge>
              <Badge variant="outline">{getAuthLabel(account.auth, locale)}</Badge>
            </div>
            <span className="break-all font-mono text-xs text-kumo-subtle">
              {account.username}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<PlayIcon size={14} />}
              disabled={!runnable || busy}
              loading={busy && runnable}
              onClick={() => onRun(account.name)}
            >
              {o.runNow}
            </Button>
            {account.state === "paused" ? (
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                loading={busy}
                onClick={() => onResume(account.name)}
              >
                {o.resume}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                icon={<PauseIcon size={14} />}
                disabled={busy}
                onClick={() => onPauseRequest(account.name)}
              >
                {o.pause}
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              icon={<PencilSimpleIcon size={14} />}
              onClick={() => onEditRequest(account.name)}
            >
              {o.editCredentials}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<TrashIcon size={14} />}
              onClick={() => onDeleteRequest(account.name)}
            >
              {m.common.delete}
            </Button>
          </div>
        </LayerCard.Secondary>

        <LayerCard.Primary>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="grid gap-1">
              <dt className="text-xs font-medium text-kumo-subtle">
                {d.nextRunLabel}
              </dt>
              <dd className="text-sm text-kumo-default">
                <TimeDisplay
                  iso={account.next_run_at}
                  nowMs={nowMs}
                  layout="inline"
                  emptyLabel={
                    account.state === "running"
                      ? d.currentlyRunning
                      : d.pausedWaitingResume
                  }
                />
              </dd>
            </div>

            <div className="grid gap-1">
              <dt className="text-xs font-medium text-kumo-subtle">
                {d.todayStatsLabel}
              </dt>
              <dd className="grid gap-0.5 tabular-nums">
                <span className="text-sm font-medium text-kumo-strong">
                  {o.todayLine(
                    m.format.requests(
                      account.today.requests,
                      formatCount(account.today.requests, locale),
                    ),
                    m.format.rounds(
                      account.today.rounds,
                      formatCount(account.today.rounds, locale),
                    ),
                  )}
                </span>
                <span className="text-xs text-kumo-subtle">
                  {o.todayBreakdown(
                    formatCount(account.today.ok, locale),
                    formatCount(account.today.rejected, locale),
                    formatCount(account.today.transient, locale),
                  )}
                </span>
              </dd>
            </div>

            <div className="grid gap-1">
              <dt className="text-xs font-medium text-kumo-subtle">
                {d.lastRoundLabel}
              </dt>
              <dd className="grid gap-0.5 tabular-nums">
                {last_round ? (
                  <>
                    <span className="text-sm font-medium text-kumo-strong">
                      {d.roundDurationInline(
                        last_round.id,
                        formatRoundDuration(
                          last_round.started_at,
                          last_round.finished_at,
                          locale,
                        ),
                      )}
                    </span>
                    <TimeDisplay
                      iso={last_round.finished_at}
                      nowMs={nowMs}
                      layout="inline"
                      includeSeconds={false}
                    />
                  </>
                ) : (
                  <span className="text-sm text-kumo-subtle">{d.noRunsYet}</span>
                )}
              </dd>
            </div>
          </dl>
        </LayerCard.Primary>
      </LayerCard>

      <SubscriptionsCard
        accountName={account.name}
        username={account.username}
        reloadKey={reloadKey}
        nowMs={nowMs}
        onUnauthorized={onUnauthorized}
      />

      <AccountNotifyCard
        accountName={account.name}
        reloadKey={reloadKey}
        onUnauthorized={onUnauthorized}
        onOpenSettings={onOpenSettings}
      />

      <div className="grid min-w-0 grid-cols-1 gap-4">
        <div className="min-w-0 border-b border-kumo-line">
          <Tabs
            variant="underline"
            tabs={tabItems}
            value={tab}
            onValueChange={(value) => setTab(value as DetailTab)}
            listClassName="h-auto flex-wrap gap-x-3 gap-y-1 border-b-0 pb-1 sm:h-7.5 sm:flex-nowrap sm:gap-4 sm:pb-2"
            indicatorClassName="hidden sm:block"
            labels={{
              scrollStart: d.tabsScrollStart,
              scrollEnd: d.tabsScrollEnd,
            }}
          />
        </div>

        {tab === "last_round" && (
          <div className="grid gap-4">
            {!last_round ? (
              <Surface className="rounded-lg p-6">
                <Empty
                  size="sm"
                  icon={<ClockIcon size={36} className="text-kumo-inactive" />}
                  title={d.noRunsYet}
                  description={d.noRunsDesc}
                />
              </Surface>
            ) : (
              <>
                {last_round.token_error && (
                  <Banner
                    variant="error"
                    icon={<WarningCircleIcon size={18} weight="fill" />}
                    title={d.tokenFailedTitle(
                      formatTokenErrorReason(last_round.token_error, locale),
                    )}
                    description={
                      <span className="grid gap-1">
                        <span>{d.errorCodeLine(last_round.token_error.code)}</span>
                        <SignInFixHint text={last_round.token_error.code} />
                      </span>
                    }
                  />
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-kumo-subtle tabular-nums">
                  <span>
                    {d.roundMetaStart(last_round.id)}{" "}
                    <TimeDisplay
                      iso={last_round.started_at}
                      nowMs={nowMs}
                      layout="inline"
                    />
                  </span>
                  <span>
                    {d.roundMetaCounts(
                      formatCount(last_round.requests, locale),
                      formatCount(last_round.ok, locale),
                      formatCount(last_round.rejected, locale),
                      formatCount(last_round.transient, locale),
                    )}
                  </span>
                </div>

                {last_round.results.length === 0 ? (
                  <Surface className="rounded-lg p-6">
                    <Empty
                      size="sm"
                      icon={
                        <ClockIcon size={36} className="text-kumo-inactive" />
                      }
                      title={d.noGraphRequestsTitle}
                      description={
                        last_round.token_error
                          ? d.noGraphRequestsTokenErr
                          : d.noGraphRequestsEmpty
                      }
                    />
                  </Surface>
                ) : (
                  <LastRoundResultsView results={last_round.results} />
                )}
              </>
            )}
          </div>
        )}

        {tab === "recent_rounds" && (
          <RecentRoundsView rounds={recent_rounds} nowMs={nowMs} />
        )}

        {tab === "endpoint_stats" && (
          <EndpointStatsView stats={endpoint_stats} nowMs={nowMs} />
        )}
      </div>
    </div>
  );
}
