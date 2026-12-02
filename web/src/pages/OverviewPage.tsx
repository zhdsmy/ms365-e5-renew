import { CaretRightIcon } from "@phosphor-icons/react/dist/csr/CaretRight";
import { ClockIcon } from "@phosphor-icons/react/dist/csr/Clock";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { PauseIcon } from "@phosphor-icons/react/dist/csr/Pause";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlayIcon } from "@phosphor-icons/react/dist/csr/Play";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { UserPlusIcon } from "@phosphor-icons/react/dist/csr/UserPlus";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Badge } from "@cloudflare/kumo/components/badge";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button, LinkButton } from "@cloudflare/kumo/components/button";
import { DropdownMenu } from "@cloudflare/kumo/components/dropdown";
import { Empty } from "@cloudflare/kumo/components/empty";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Link } from "@cloudflare/kumo/components/link";
import { SkeletonLine } from "@cloudflare/kumo/components/loader";
import { Surface } from "@cloudflare/kumo/components/surface";
import { Table } from "@cloudflare/kumo/components/table";
import type { AccountSummary, OverviewResponse } from "../api/types";
import { CounterCard, CounterSummary } from "../components/CounterCard";
import { TimeDisplay } from "../components/TimeDisplay";
import { useI18n } from "../i18n";
import { formatApiError, formatPauseReason } from "../i18n/errors";
import { formatAbsoluteTime, formatCount } from "../lib/format";
import { accountHref, ADD_ACCOUNT_HREF } from "../lib/router";
import {
  canRunAccount,
  getAccountStateBadge,
  getAuthLabel,
} from "../lib/state";

interface OverviewPageProps {
  overview: OverviewResponse | null;
  loading: boolean;
  error: unknown;
  nowMs: number;
  busyAccount: string | null;
  onRetry: () => void;
  onRunAccount: (name: string) => void;
  onPauseRequest: (name: string) => void;
  onResumeAccount: (name: string) => void;
  onEditRequest: (name: string) => void;
  onDeleteRequest: (name: string) => void;
}

function LastRoundCell({
  account,
  nowMs,
}: {
  account: AccountSummary;
  nowMs: number;
}) {
  const { locale, m } = useI18n();
  const round = account.last_round;
  if (!round) {
    return <span className="text-sm text-kumo-subtle">{m.overview.noRecords}</span>;
  }

  if (round.token_error) {
    return (
      <div className="grid gap-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="error">{m.overview.tokenErrorBadge}</Badge>
          <span className="font-mono text-xs text-kumo-danger">
            {round.token_error.code}
          </span>
        </div>
        <TimeDisplay
          iso={round.finished_at}
          nowMs={nowMs}
          layout="inline"
          includeSeconds={false}
        />
      </div>
    );
  }

  return (
    <div className="grid gap-0.5 tabular-nums">
      <div className="flex flex-wrap items-center gap-1 text-sm">
        <span className="font-medium text-kumo-success">
          {formatCount(round.ok, locale)}
        </span>
        <span className="text-kumo-subtle">/</span>
        <span
          className={
            round.rejected > 0
              ? "font-medium text-kumo-danger"
              : "text-kumo-subtle"
          }
        >
          {formatCount(round.rejected, locale)}
        </span>
        <span className="text-kumo-subtle">/</span>
        <span
          className={
            round.transient > 0
              ? "font-medium text-kumo-warning"
              : "text-kumo-subtle"
          }
        >
          {formatCount(round.transient, locale)}
        </span>
      </div>
      <TimeDisplay
        iso={round.finished_at}
        nowMs={nowMs}
        layout="inline"
        includeSeconds={false}
      />
    </div>
  );
}

function AccountActions({
  account,
  busy,
  nowrap = false,
  onRun,
  onPause,
  onResume,
  onEdit,
  onDelete,
}: {
  account: AccountSummary;
  busy: boolean;
  nowrap?: boolean;
  onRun: () => void;
  onPause: () => void;
  onResume: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { m } = useI18n();
  const runnable = canRunAccount(account.state);

  return (
    <div
      className={`flex items-center gap-1.5 ${nowrap ? "flex-nowrap" : "flex-wrap"}`}
    >
      <Button
        size="sm"
        variant="secondary"
        icon={<PlayIcon size={14} />}
        disabled={!runnable || busy}
        loading={busy && runnable}
        onClick={onRun}
      >
        {m.overview.runNow}
      </Button>
      {account.state === "paused" ? (
        <Button
          size="sm"
          variant="primary"
          disabled={busy}
          loading={busy}
          onClick={onResume}
        >
          {m.overview.resume}
        </Button>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          icon={<PauseIcon size={14} />}
          disabled={busy}
          onClick={onPause}
        >
          {m.overview.pause}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenu.Trigger
          render={
            <Button
              size="sm"
              variant="ghost"
              shape="square"
              icon={<DotsThreeIcon size={16} weight="bold" />}
              aria-label={m.overview.moreActionsAria(account.name)}
            />
          }
        />
        <DropdownMenu.Content align="end">
          <DropdownMenu.Item icon={<PencilSimpleIcon size={15} />} onClick={onEdit}>
            {m.overview.editCredentials}
          </DropdownMenu.Item>
          <DropdownMenu.Item
            icon={<TrashIcon size={15} />}
            variant="danger"
            onClick={onDelete}
          >
            {m.common.delete}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu>
    </div>
  );
}

export function OverviewPage({
  overview,
  loading,
  error,
  nowMs,
  busyAccount,
  onRetry,
  onRunAccount,
  onPauseRequest,
  onResumeAccount,
  onEditRequest,
  onDeleteRequest,
}: OverviewPageProps) {
  const { locale, m } = useI18n();
  const o = m.overview;

  if (!overview && loading) {
    return (
      <div className="grid gap-6" aria-busy="true" aria-label={o.loadingAria}>
        <div className="grid gap-4 md:grid-cols-2">
          <Surface className="grid gap-3 rounded-lg p-5">
            <SkeletonLine />
            <SkeletonLine />
            <SkeletonLine />
          </Surface>
          <Surface className="hidden gap-3 rounded-lg p-5 md:grid">
            <SkeletonLine />
            <SkeletonLine />
            <SkeletonLine />
          </Surface>
        </div>
        <Surface className="grid gap-3 rounded-lg p-5">
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonLine />
        </Surface>
      </div>
    );
  }

  if (!overview && error !== null) {
    return (
      <Surface className="rounded-lg p-6">
        <Empty
          icon={<WarningCircleIcon size={44} className="text-kumo-danger" />}
          title={o.loadErrorTitle}
          description={formatApiError(error, locale, m.app.loadOverviewFailed)}
          contents={
            <Button variant="primary" onClick={onRetry}>
              {o.reload}
            </Button>
          }
        />
      </Surface>
    );
  }

  if (!overview) return null;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-kumo-subtle">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <ClockIcon size={14} />
            {o.startedLabel}{" "}
            <TimeDisplay
              iso={overview.started_at}
              nowMs={nowMs}
              layout="inline"
              includeSeconds={false}
            />
          </span>
          <span>{o.timezone(overview.timezone)}</span>
        </div>
        <span className="tabular-nums">
          {o.updatedNote(formatAbsoluteTime(overview.now, { nowMs, locale }))}
        </span>
      </div>

      {/* Below md, yesterday folds into one line under today's card. */}
      <section aria-label={o.statsRegionAria} className="grid gap-4 md:grid-cols-2">
        <CounterCard
          title={o.todayTitle}
          counters={overview.today}
          footer={
            <CounterSummary
              label={o.yesterdayShort}
              counters={overview.yesterday}
              className="md:hidden"
            />
          }
        />
        <CounterCard
          title={o.yesterdayTitle}
          counters={overview.yesterday}
          className="hidden md:flex"
        />
      </section>

      <section aria-label={o.accountsRegionAria} className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-kumo-strong">
              {o.accountsHeading}
            </h2>
            <Badge variant="neutral">{formatCount(overview.accounts.length, locale)}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-xs text-kumo-subtle">
              {o.lastRoundLegend}
            </span>
            <LinkButton
              size="sm"
              variant="secondary"
              href={ADD_ACCOUNT_HREF}
              icon={<UserPlusIcon size={14} />}
            >
              {o.addAccount}
            </LinkButton>
          </div>
        </div>

        {/* Desktop table (>= 1024px) */}
        <LayerCard className="hidden overflow-x-auto p-0 lg:block">
          <Table className="[&_td]:px-2 [&_th]:px-2 [&_td:first-child]:pl-3 [&_th:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:last-child]:pr-3">
            <Table.Header>
              <Table.Row>
                <Table.Head className="whitespace-nowrap">{o.colAccount}</Table.Head>
                <Table.Head className="whitespace-nowrap">{o.colAuth}</Table.Head>
                <Table.Head className="whitespace-nowrap">{o.colState}</Table.Head>
                <Table.Head className="whitespace-nowrap">{o.colLastRound}</Table.Head>
                <Table.Head className="whitespace-nowrap">{o.colNextRun}</Table.Head>
                <Table.Head className="whitespace-nowrap">{o.colToday}</Table.Head>
                <Table.Head className="whitespace-nowrap text-right">{o.colActions}</Table.Head>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {overview.accounts.map((account) => {
                const stateBadge = getAccountStateBadge(account.state, locale);
                const isBusy = busyAccount === account.name;
                const pauseReason = account.pause
                  ? formatPauseReason(account.pause, locale)
                  : null;
                return (
                  <Table.Row key={account.name}>
                    <Table.Cell>
                      <div className="grid gap-0.5">
                        <Link
                          href={accountHref(account.name)}
                          variant="plain"
                          className="inline-flex items-center gap-1 font-semibold text-kumo-strong hover:text-kumo-link"
                        >
                          <span>{account.name}</span>
                          <CaretRightIcon size={13} />
                        </Link>
                        <span className="font-mono text-xs text-kumo-subtle">
                          {account.username}
                        </span>
                      </div>
                    </Table.Cell>

                    <Table.Cell className="whitespace-nowrap">
                      <Badge variant="outline">
                        {getAuthLabel(account.auth, locale)}
                      </Badge>
                    </Table.Cell>

                    <Table.Cell>
                      <div className="grid min-w-0 justify-items-start gap-1">
                        <Badge
                          appearance={stateBadge.appearance}
                          variant={stateBadge.variant}
                          className="whitespace-nowrap"
                        >
                          {stateBadge.label}
                        </Badge>
                        {account.pause && pauseReason && (
                          <span
                            className="line-clamp-2 max-w-44 text-xs leading-snug text-kumo-subtle"
                            title={`${account.pause.code}: ${pauseReason}`}
                          >
                            {pauseReason}
                          </span>
                        )}
                      </div>
                    </Table.Cell>

                    <Table.Cell className="whitespace-nowrap">
                      <LastRoundCell account={account} nowMs={nowMs} />
                    </Table.Cell>

                    <Table.Cell className="whitespace-nowrap">
                      <TimeDisplay
                        iso={account.next_run_at}
                        nowMs={nowMs}
                        layout="stacked"
                        includeSeconds={false}
                        emptyLabel={
                          account.state === "running"
                            ? o.runningLabel
                            : o.pausedLabel
                        }
                      />
                    </Table.Cell>

                    <Table.Cell className="whitespace-nowrap">
                      <div className="grid gap-0.5 tabular-nums">
                        <span className="text-sm text-kumo-default">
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
                      </div>
                    </Table.Cell>

                    <Table.Cell className="whitespace-nowrap text-right">
                      <div className="flex justify-end">
                        <AccountActions
                          account={account}
                          busy={isBusy}
                          nowrap
                          onRun={() => onRunAccount(account.name)}
                          onPause={() => onPauseRequest(account.name)}
                          onResume={() => onResumeAccount(account.name)}
                          onEdit={() => onEditRequest(account.name)}
                          onDelete={() => onDeleteRequest(account.name)}
                        />
                      </div>
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table>
        </LayerCard>

        {/* Stacked cards for narrow and tablet viewports (< 1024px) */}
        <div className="grid gap-3 lg:hidden">
          {overview.accounts.map((account) => {
            const stateBadge = getAccountStateBadge(account.state, locale);
            const isBusy = busyAccount === account.name;
            const pauseReason = account.pause
              ? formatPauseReason(account.pause, locale)
              : null;
            return (
              <LayerCard key={account.name}>
                <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Link
                      href={accountHref(account.name)}
                      variant="plain"
                      className="inline-flex items-center gap-1 text-base font-semibold text-kumo-strong hover:text-kumo-link"
                    >
                      <span>{account.name}</span>
                      <CaretRightIcon size={14} />
                    </Link>
                    <Badge
                      appearance={stateBadge.appearance}
                      variant={stateBadge.variant}
                    >
                      {stateBadge.label}
                    </Badge>
                    <Badge variant="outline">
                      {getAuthLabel(account.auth, locale)}
                    </Badge>
                  </div>
                  <span className="min-w-0 break-all font-mono text-xs text-kumo-subtle">
                    {account.username}
                  </span>
                </LayerCard.Secondary>

                <LayerCard.Primary className="grid gap-4">
                  {account.pause && pauseReason && (
                    <Banner
                      variant={
                        account.pause.code === "manual" ? "alert" : "error"
                      }
                      size="sm"
                      title={o.pausedBannerTitle(pauseReason)}
                      description={o.codePrefix(account.pause.code)}
                    />
                  )}

                  <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="grid gap-1">
                      <dt className="text-xs font-medium text-kumo-subtle">
                        {o.lastRoundMobileLabel}
                      </dt>
                      <dd>
                        <LastRoundCell account={account} nowMs={nowMs} />
                      </dd>
                    </div>

                    <div className="grid gap-1">
                      <dt className="text-xs font-medium text-kumo-subtle">
                        {o.colNextRun}
                      </dt>
                      <dd>
                        <TimeDisplay
                          iso={account.next_run_at}
                          nowMs={nowMs}
                          layout="inline"
                          includeSeconds={false}
                          emptyLabel={
                            account.state === "running"
                              ? o.runningLabel
                              : o.pausedLabel
                          }
                        />
                      </dd>
                    </div>

                    <div className="grid gap-1">
                      <dt className="text-xs font-medium text-kumo-subtle">
                        {o.colToday}
                      </dt>
                      <dd className="grid gap-0.5 tabular-nums">
                        <span className="text-sm text-kumo-default">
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
                  </dl>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-kumo-hairline pt-3">
                    <AccountActions
                      account={account}
                      busy={isBusy}
                      onRun={() => onRunAccount(account.name)}
                      onPause={() => onPauseRequest(account.name)}
                      onResume={() => onResumeAccount(account.name)}
                      onEdit={() => onEditRequest(account.name)}
                      onDelete={() => onDeleteRequest(account.name)}
                    />
                    <Link
                      href={accountHref(account.name)}
                      variant="plain"
                      className="inline-flex items-center gap-1 text-sm font-medium"
                    >
                      {o.viewDetails}
                      <CaretRightIcon size={14} />
                    </Link>
                  </div>
                </LayerCard.Primary>
              </LayerCard>
            );
          })}
        </div>
      </section>
    </div>
  );
}
