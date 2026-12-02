import { Breadcrumbs } from "@cloudflare/kumo/components/breadcrumbs";
import { useI18n } from "../i18n";

/** "Overview > current" above a sub-page. No fixed height: the page gap spaces it. */
export function PageCrumbs({ current }: { current: string }) {
  const { m } = useI18n();
  return (
    <Breadcrumbs size="sm" className="h-auto">
      <Breadcrumbs.Link href="#/">{m.common.overview}</Breadcrumbs.Link>
      <Breadcrumbs.Separator />
      <Breadcrumbs.Current>{current}</Breadcrumbs.Current>
    </Breadcrumbs>
  );
}
