import { Tooltip } from "@cloudflare/kumo/components/tooltip";
import { useI18n } from "../i18n";
import {
  formatAbsoluteTime,
  formatFullLocalTime,
  formatRelativeTime,
} from "../lib/format";

interface TimeDisplayProps {
  iso: string | null;
  nowMs: number;
  layout?: "stacked" | "inline";
  includeSeconds?: boolean;
  emptyLabel?: string;
}

export function TimeDisplay({
  iso,
  nowMs,
  layout = "stacked",
  includeSeconds = true,
  emptyLabel = "—",
}: TimeDisplayProps) {
  const { locale } = useI18n();

  if (!iso) {
    return <span className="text-kumo-subtle">{emptyLabel}</span>;
  }

  const abs = formatAbsoluteTime(iso, { nowMs, includeSeconds, locale });
  const rel = formatRelativeTime(iso, nowMs, locale);
  const full = formatFullLocalTime(iso, locale);

  if (layout === "inline") {
    return (
      <Tooltip
        content={full}
        render={
          <time
            dateTime={iso}
            className="inline-flex flex-wrap items-baseline gap-x-1.5 tabular-nums"
          >
            <span>{abs}</span>
            <span className="text-xs text-kumo-subtle">({rel})</span>
          </time>
        }
      />
    );
  }

  return (
    <Tooltip
      content={full}
      render={
        <time dateTime={iso} className="inline-flex flex-col tabular-nums">
          <span className="text-sm text-kumo-default">{abs}</span>
          <span className="text-xs text-kumo-subtle">{rel}</span>
        </time>
      }
    />
  );
}
