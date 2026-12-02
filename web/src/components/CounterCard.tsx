import type { ReactNode } from "react";
import { Badge } from "@cloudflare/kumo/components/badge";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Meter } from "@cloudflare/kumo/components/meter";
import type { Counters } from "../api/types";
import { useI18n } from "../i18n";
import {
  computeSuccessRate,
  formatCount,
  formatSuccessRate,
} from "../lib/format";

interface CounterCardProps {
  title: string;
  counters: Counters;
  className?: string;
  footer?: ReactNode;
}

export function CounterCard({
  title,
  counters,
  className,
  footer,
}: CounterCardProps) {
  const { locale, m } = useI18n();
  const rate = computeSuccessRate(counters);
  // Six characters ("99,999") fit a quarter of a full-width card on desktop.
  // Narrow screens (< sm) and two-column tablet (md..lg) use two columns so
  // longer English/Japanese labels never wrap mid-word or crowd values.
  const wide = [
    counters.requests,
    counters.ok,
    counters.rejected,
    counters.transient,
  ].some((value) => formatCount(value, locale).length > 6);

  return (
    <LayerCard className={`min-w-0 ${className ?? ""}`}>
      <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-kumo-strong">{title}</span>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline">
            {m.format.rounds(counters.rounds, formatCount(counters.rounds, locale))}
          </Badge>
          <span className="text-xs text-kumo-subtle tabular-nums">
            {m.counters.successRate(formatSuccessRate(counters, locale))}
          </span>
        </div>
      </LayerCard.Secondary>

      <LayerCard.Primary className="grid gap-4">
        <dl
          className={`grid gap-3 ${
            wide ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4 md:grid-cols-2 lg:grid-cols-4"
          }`}
        >
          <div className="grid min-w-0 gap-0.5">
            <dt className="text-xs text-kumo-subtle">{m.counters.totalRequests}</dt>
            <dd className="text-lg font-semibold text-kumo-strong tabular-nums sm:text-xl">
              {formatCount(counters.requests, locale)}
            </dd>
          </div>
          <div className="grid min-w-0 gap-0.5">
            <dt className="text-xs text-kumo-subtle">{m.counters.succeeded}</dt>
            <dd className="text-lg font-semibold text-kumo-success tabular-nums sm:text-xl">
              {formatCount(counters.ok, locale)}
            </dd>
          </div>
          <div className="grid min-w-0 gap-0.5">
            <dt className="text-xs text-kumo-subtle">{m.counters.rejected}</dt>
            <dd
              className={`text-lg font-semibold tabular-nums sm:text-xl ${
                counters.rejected > 0 ? "text-kumo-danger" : "text-kumo-default"
              }`}
            >
              {formatCount(counters.rejected, locale)}
            </dd>
          </div>
          <div className="grid min-w-0 gap-0.5">
            <dt className="text-xs text-kumo-subtle">{m.counters.transient}</dt>
            <dd
              className={`text-lg font-semibold tabular-nums sm:text-xl ${
                counters.transient > 0
                  ? "text-kumo-warning"
                  : "text-kumo-default"
              }`}
            >
              {formatCount(counters.transient, locale)}
            </dd>
          </div>
        </dl>

        <Meter
          label={m.counters.successShare}
          value={rate ?? 0}
          max={100}
          customValue={
            counters.requests > 0
              ? `${formatCount(counters.ok, locale)} / ${formatCount(counters.requests, locale)}`
              : m.counters.noRequests
          }
        />

        {footer}
      </LayerCard.Primary>
    </LayerCard>
  );
}

interface CounterSummaryProps {
  label: string;
  counters: Counters;
  className?: string;
}

/** One-line summary of a counter set, for narrow screens. */
export function CounterSummary({
  label,
  counters,
  className,
}: CounterSummaryProps) {
  const { locale, m } = useI18n();
  const roundsText = m.format.rounds(
    counters.rounds,
    formatCount(counters.rounds, locale),
  );
  const requestsText = m.format.requests(
    counters.requests,
    formatCount(counters.requests, locale),
  );

  return (
    <p
      className={`flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-kumo-hairline pt-3 text-sm tabular-nums ${className ?? ""}`}
    >
      <span className="font-medium text-kumo-strong">{label}</span>
      <span className="text-kumo-subtle">
        {counters.requests > 0
          ? m.counters.summaryStats(
              roundsText,
              requestsText,
              formatSuccessRate(counters, locale),
            )
          : m.counters.summaryNoRequests(roundsText)}
      </span>
      {counters.rejected > 0 && (
        <span className="text-kumo-danger">
          {m.counters.rejectedShort(formatCount(counters.rejected, locale))}
        </span>
      )}
      {counters.transient > 0 && (
        <span className="text-kumo-warning">
          {m.counters.transientShort(formatCount(counters.transient, locale))}
        </span>
      )}
    </p>
  );
}
