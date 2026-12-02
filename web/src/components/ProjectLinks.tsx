import { GithubLogoIcon } from "@phosphor-icons/react/dist/csr/GithubLogo";
import { Badge } from "@cloudflare/kumo/components/badge";
import { LinkButton } from "@cloudflare/kumo/components/button";
import { Tooltip } from "@cloudflare/kumo/components/tooltip";
import { useI18n } from "../i18n";
import { COPYRIGHT, REPO_URL, commitUrl } from "../lib/project";

/** "v0.3.1 · a1b2c3d", linking to the commit on GitHub when the build knows it. */
export function VersionBadge({
  version,
  commit,
  className,
}: {
  version: string;
  commit: string;
  className?: string;
}) {
  const { m } = useI18n();
  if (!commit) {
    return (
      <Badge variant="outline" className={className}>
        v{version}
      </Badge>
    );
  }
  return (
    <a
      href={commitUrl(commit)}
      target="_blank"
      rel="noopener noreferrer"
      title={m.header.viewCommit(commit)}
      className={`no-underline ${className ?? ""}`}
    >
      <Badge variant="outline">
        v{version} · {commit}
      </Badge>
    </a>
  );
}

/** Square header button that opens the repository on GitHub. */
export function GitHubButton() {
  const { m } = useI18n();
  return (
    <Tooltip
      content={m.header.github}
      render={
        <LinkButton
          href={REPO_URL}
          external
          variant="ghost"
          size="sm"
          shape="square"
          icon={<GithubLogoIcon size={16} />}
          aria-label={m.header.github}
        />
      }
    />
  );
}

export function AppFooter() {
  return (
    <footer className="px-4 py-4 text-center text-xs text-kumo-subtle sm:px-6">
      {COPYRIGHT}
    </footer>
  );
}
