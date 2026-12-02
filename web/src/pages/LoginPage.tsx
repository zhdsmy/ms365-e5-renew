import { useState, type FormEvent } from "react";
import { KeyIcon } from "@phosphor-icons/react/dist/csr/Key";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { Input } from "@cloudflare/kumo/components/input";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import type { ApiError } from "../api/client";
import { AppMark } from "../components/AppMark";
import { DevMockMenu } from "../components/DevMockMenu";
import { LanguageMenu } from "../components/LanguageMenu";
import { AppFooter, GitHubButton, VersionBadge } from "../components/ProjectLinks";
import { ThemeMenu } from "../components/ThemeMenu";
import { useI18n } from "../i18n";
import { formatApiError } from "../i18n/errors";
import type { ResolvedTheme, ThemePreference } from "../lib/theme";

export type AuthNotice =
  | { kind: "error"; error: ApiError }
  | { kind: "logged_out" }
  | null;

type LoginError = { kind: "empty" } | { kind: "submit"; error: unknown } | null;

interface LoginPageProps {
  version: string | null;
  commit: string;
  initialNotice: AuthNotice;
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onThemeChange: (next: ThemePreference) => void;
  onSubmitToken: (token: string) => Promise<unknown | null>;
  onMockMutated?: () => void;
}

export function LoginPage({
  version,
  commit,
  initialNotice,
  themePreference,
  resolvedTheme,
  onThemeChange,
  onSubmitToken,
  onMockMutated,
}: LoginPageProps) {
  const { locale, m } = useI18n();
  const [token, setToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<LoginError>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = token.trim();
    if (!trimmed) {
      setError({ kind: "empty" });
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const err = await onSubmitToken(trimmed);
      if (err) {
        setError({ kind: "submit", error: err });
      }
    } finally {
      setSubmitting(false);
    }
  }

  const errorText =
    error === null
      ? undefined
      : error.kind === "empty"
        ? m.login.tokenEmptyError
        : formatApiError(error.error, locale, m.login.verifyFailed);

  const noticeText =
    initialNotice === null
      ? null
      : initialNotice.kind === "logged_out"
        ? m.login.loggedOutNotice
        : initialNotice.error.code === "unauthorized"
          ? null
          : formatApiError(initialNotice.error, locale);

  return (
    <div className="flex min-h-dvh flex-col bg-kumo-canvas text-kumo-default">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-end gap-1.5 px-4 py-3 sm:px-6">
        {import.meta.env.DEV && onMockMutated && (
          <DevMockMenu onMutated={onMockMutated} />
        )}
        <LanguageMenu />
        <ThemeMenu
          preference={themePreference}
          resolved={resolvedTheme}
          onChange={onThemeChange}
        />
        <GitHubButton />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-4">
        <div className="w-full max-w-md">
          <LayerCard>
            <LayerCard.Secondary className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-kumo-strong">
                <AppMark size={18} className="text-kumo-brand" />
                <span>MS365 E5 Renew</span>
              </div>
              {version && <VersionBadge version={version} commit={commit} />}
            </LayerCard.Secondary>

            <LayerCard.Primary className="grid gap-5 p-6">
              <div className="grid gap-1">
                <h1 className="text-lg font-semibold text-kumo-strong">
                  {m.login.heading}
                </h1>
                <p className="text-sm text-kumo-subtle">
                  {m.login.description}
                </p>
              </div>

              {noticeText && !errorText && (
                <Banner variant="secondary" size="sm" title={noticeText} />
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-4">
                <Input
                  type="password"
                  label={m.login.tokenLabel}
                  placeholder={m.login.tokenPlaceholder}
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value);
                    if (error) setError(null);
                  }}
                  variant={errorText ? "error" : "default"}
                  error={errorText}
                  autoComplete="current-password"
                  autoFocus
                  disabled={submitting}
                />

                <Button
                  type="submit"
                  variant="primary"
                  icon={<KeyIcon size={16} />}
                  loading={submitting}
                  className="w-full justify-center"
                >
                  {m.login.submit}
                </Button>
              </form>
            </LayerCard.Primary>
          </LayerCard>
        </div>
      </main>

      <AppFooter />
    </div>
  );
}
