import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GearSixIcon } from "@phosphor-icons/react/dist/csr/GearSix";
import { SignOutIcon } from "@phosphor-icons/react/dist/csr/SignOut";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Banner } from "@cloudflare/kumo/components/banner";
import {
  Button,
  RefreshButton,
} from "@cloudflare/kumo/components/button";
import {
  Toasty,
  useKumoToastManager,
} from "@cloudflare/kumo/components/toast";
import { Tooltip, TooltipProvider } from "@cloudflare/kumo/components/tooltip";
import {
  api,
  ApiError,
  clearStoredToken,
  setStoredToken,
} from "./api/client";
import type {
  AccountDetailResponse,
  AccountSummary,
  OverviewResponse,
} from "./api/types";
import { AppMark } from "./components/AppMark";
import { DeleteAccountDialog } from "./components/DeleteAccountDialog";
import { DevMockMenu } from "./components/DevMockMenu";
import { EditAccountDialog } from "./components/EditAccountDialog";
import { LanguageMenu } from "./components/LanguageMenu";
import { AppFooter, GitHubButton, VersionBadge } from "./components/ProjectLinks";
import { PauseAccountDialog } from "./components/PauseAccountDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { ThemeMenu } from "./components/ThemeMenu";
import { I18nProvider, useI18n } from "./i18n";
import { formatApiError } from "./i18n/errors";
import {
  accountHref,
  navigateHash,
  useHashRoute,
} from "./lib/router";
import { useTheme } from "./lib/theme";
import { AccountDetailPage } from "./pages/AccountDetailPage";
import { AddAccountWizard } from "./pages/AddAccountPage";
import { LoginPage, type AuthNotice } from "./pages/LoginPage";
import { OverviewPage } from "./pages/OverviewPage";

const POLL_INTERVAL_MS = 10_000;
const CLOCK_TICK_MS = 15_000;
// Duration of one turn of Kumo's `animate-refresh` class.
const REFRESH_SPIN_MS = 1_000;

function AppContent() {
  const { locale, m } = useI18n();
  const route = useHashRoute();
  const { preference, resolved, setPreference } = useTheme();
  const toasts = useKumoToastManager();

  const [version, setVersion] = useState<string | null>(null);
  const [commit, setCommit] = useState("");
  const [authRequired, setAuthRequired] = useState(false);
  const [unauthorized, setUnauthorized] = useState(false);
  const [authNotice, setAuthNotice] = useState<AuthNotice>(null);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<unknown>(null);

  const [detail, setDetail] = useState<AccountDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<unknown>(null);

  // Incremented by the manual refresh to reload data the pages load themselves.
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountReload, setAccountReload] = useState(0);

  const [refreshError, setRefreshError] = useState<unknown>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [busyAccount, setBusyAccount] = useState<string | null>(null);
  const [pauseTarget, setPauseTarget] = useState<string | null>(null);
  const [pauseSubmitting, setPauseSubmitting] = useState(false);
  const [editTarget, setEditTarget] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const clockOffsetRef = useRef(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const overviewRef = useRef<OverviewResponse | null>(null);
  const detailRef = useRef<AccountDetailResponse | null>(null);

  overviewRef.current = overview;
  detailRef.current = detail;

  const syncServerClock = useCallback((serverNowIso: string) => {
    const parsed = Date.parse(serverNowIso);
    if (!Number.isNaN(parsed)) {
      clockOffsetRef.current = parsed - Date.now();
      setNowMs(parsed);
    }
  }, []);

  const handleUnauthorized = useCallback((notice: AuthNotice = null) => {
    clearStoredToken();
    setPauseTarget(null);
    setEditTarget(null);
    setDeleteTarget(null);
    setSettingsOpen(false);
    setUnauthorized(true);
    setAuthNotice(notice);
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      const h = await api.getHealth();
      setVersion(h.version);
      setCommit(h.commit);
      setAuthRequired(h.auth_required);
    } catch {
      // Health failure is surfaced by the main data requests.
    }
  }, []);

  const fetchOverview = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent && !overviewRef.current) {
        setOverviewLoading(true);
      }
      try {
        const data = await api.getOverview();
        setOverview(data);
        setVersion(data.version);
        setCommit(data.commit);
        setOverviewError(null);
        setRefreshError(null);
        setUnauthorized(false);
        syncServerClock(data.now);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && err.status === 401) {
          setAuthRequired(true);
          handleUnauthorized({ kind: "error", error: err });
          return;
        }
        if (overviewRef.current) {
          setRefreshError(err);
        } else {
          setOverviewError(err);
        }
      } finally {
        setOverviewLoading(false);
      }
    },
    [handleUnauthorized, syncServerClock],
  );

  const fetchAccountDetail = useCallback(
    async (name: string, opts?: { silent?: boolean }) => {
      const hasMatchingData = detailRef.current?.account.name === name;
      if (!hasMatchingData) {
        setDetail(null);
        setDetailError(null);
      }
      if (!opts?.silent && !hasMatchingData) {
        setDetailLoading(true);
      }
      try {
        const data = await api.getAccountDetail(name);
        setDetail(data);
        setDetailError(null);
        setRefreshError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && err.status === 401) {
          setAuthRequired(true);
          handleUnauthorized({ kind: "error", error: err });
          return;
        }
        if (hasMatchingData) {
          setRefreshError(err);
        } else {
          setDetailError(err);
        }
      } finally {
        setDetailLoading(false);
      }
    },
    [handleUnauthorized],
  );

  const handlePageUnauthorized = useCallback(
    (err: ApiError) => {
      setAuthRequired(true);
      handleUnauthorized({ kind: "error", error: err });
    },
    [handleUnauthorized],
  );

  const refreshActiveViews = useCallback(
    async (opts?: { silent?: boolean }) => {
      const jobs: Array<Promise<void>> = [fetchOverview(opts)];
      if (route.page === "account") {
        jobs.push(fetchAccountDetail(route.name, opts));
      }
      await Promise.all(jobs);
    },
    [fetchAccountDetail, fetchOverview, route],
  );

  // Only manual refreshes spin the icon. Requests usually finish in tens of
  // milliseconds, so keep spinning to the end of a whole turn of Kumo's
  // `animate-refresh` (1 s linear) to make the feedback visible.
  const handleManualRefresh = useCallback(async () => {
    if (manualRefreshing) return;
    setManualRefreshing(true);
    if (route.page === "account") setAccountReload((n) => n + 1);
    const startedAt = Date.now();
    try {
      await refreshActiveViews();
    } finally {
      const elapsed = Date.now() - startedAt;
      const turns = Math.max(1, Math.ceil(elapsed / REFRESH_SPIN_MS));
      await new Promise((resolve) =>
        window.setTimeout(resolve, turns * REFRESH_SPIN_MS - elapsed),
      );
      setManualRefreshing(false);
    }
  }, [manualRefreshing, refreshActiveViews, route.page]);

  // Initial health check
  useEffect(() => {
    void fetchHealth();
  }, [fetchHealth]);

  // Load route-specific data on route change or auth recovery
  useEffect(() => {
    if (unauthorized) return;
    void fetchOverview();
    if (route.page === "account") {
      void fetchAccountDetail(route.name);
    }
  }, [fetchAccountDetail, fetchOverview, route, unauthorized]);

  // Poll overview and active account detail every 10 s while visible
  useEffect(() => {
    if (unauthorized) return;

    let pollTimer: number | null = null;
    let clockTimer: number | null = null;

    const startTimers = () => {
      if (pollTimer === null) {
        pollTimer = window.setInterval(() => {
          void refreshActiveViews({ silent: true });
        }, POLL_INTERVAL_MS);
      }
      if (clockTimer === null) {
        clockTimer = window.setInterval(() => {
          setNowMs(Date.now() + clockOffsetRef.current);
        }, CLOCK_TICK_MS);
      }
    };

    const stopTimers = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (clockTimer !== null) {
        window.clearInterval(clockTimer);
        clockTimer = null;
      }
    };

    if (document.visibilityState === "visible") {
      startTimers();
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now() + clockOffsetRef.current);
        void refreshActiveViews({ silent: true });
        startTimers();
      } else {
        stopTimers();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stopTimers();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refreshActiveViews, unauthorized]);

  const accountNames = useMemo(
    () => overview?.accounts.map((a) => a.name) ?? [],
    [overview],
  );

  async function handleLoginSubmit(token: string): Promise<unknown | null> {
    try {
      const data = await api.getOverview({ tokenOverride: token });
      setStoredToken(token);
      setOverview(data);
      setVersion(data.version);
      setCommit(data.commit);
      setOverviewError(null);
      setRefreshError(null);
      setUnauthorized(false);
      setAuthNotice(null);
      syncServerClock(data.now);
      void fetchHealth();
      return null;
    } catch (err) {
      return err;
    }
  }

  function handleLogout() {
    clearStoredToken();
    setOverview(null);
    setDetail(null);
    setRefreshError(null);
    setOverviewError(null);
    setDetailError(null);
    setEditTarget(null);
    setDeleteTarget(null);
    setSettingsOpen(false);
    setUnauthorized(true);
    setAuthNotice({ kind: "logged_out" });
  }

  async function handleRunAccount(name: string) {
    setBusyAccount(name);
    try {
      await api.runAccount(name);
      toasts.add({
        variant: "success",
        title: m.app.toastRunTitle(name),
        description: m.app.toastRunDesc,
      });
      await refreshActiveViews({ silent: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthRequired(true);
        handleUnauthorized({ kind: "error", error: err });
        return;
      }
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        (err.code === "busy" || err.code === "paused")
      ) {
        toasts.add({
          variant: "warning",
          title:
            err.code === "busy" ? m.app.toastBusyTitle : m.app.toastPausedTitle,
          description: formatApiError(err, locale),
        });
        await refreshActiveViews({ silent: true });
        return;
      }
      toasts.add({
        variant: "error",
        title: m.app.toastRunFailed(name),
        description: formatApiError(err, locale),
      });
    } finally {
      setBusyAccount(null);
    }
  }

  async function handleConfirmPause(name: string, reason: string) {
    setPauseSubmitting(true);
    setBusyAccount(name);
    try {
      await api.pauseAccount(name, reason);
      setPauseTarget(null);
      toasts.add({
        variant: "success",
        title: m.app.toastPauseTitle(name),
        description: reason
          ? m.app.toastPauseReason(reason)
          : m.app.toastPauseManualDesc,
      });
      await refreshActiveViews({ silent: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthRequired(true);
        handleUnauthorized({ kind: "error", error: err });
        return;
      }
      toasts.add({
        variant: "error",
        title: m.app.toastPauseFailed(name),
        description: formatApiError(err, locale),
      });
    } finally {
      setPauseSubmitting(false);
      setBusyAccount(null);
    }
  }

  async function handleResumeAccount(name: string) {
    setBusyAccount(name);
    try {
      await api.resumeAccount(name);
      toasts.add({
        variant: "success",
        title: m.app.toastResumeTitle(name),
        description: m.app.toastResumeDesc,
      });
      await refreshActiveViews({ silent: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthRequired(true);
        handleUnauthorized({ kind: "error", error: err });
        return;
      }
      toasts.add({
        variant: "error",
        title: m.app.toastResumeFailed(name),
        description: formatApiError(err, locale),
      });
    } finally {
      setBusyAccount(null);
    }
  }

  function handleAccountAdded(account: AccountSummary) {
    toasts.add({
      variant: "success",
      title: m.app.toastAddedTitle(account.name),
      description: m.app.toastAddedDesc,
    });
    void fetchOverview({ silent: true });
    navigateHash(accountHref(account.name));
  }

  function handleAccountSaved(account: AccountSummary) {
    setEditTarget(null);
    toasts.add({
      variant: "success",
      title: m.app.toastSavedTitle(account.name),
      description: m.app.toastSavedDesc,
    });
    void refreshActiveViews({ silent: true });
  }

  function handleAccountDeleted(name: string) {
    setDeleteTarget(null);
    toasts.add({ variant: "success", title: m.app.toastDeletedTitle(name) });
    setDetail(null);
    navigateHash("#/");
    void fetchOverview({ silent: true });
  }

  function handleMockMutated() {
    void fetchHealth();
    setUnauthorized(false);
    setAuthNotice(null);
    void refreshActiveViews();
  }

  if (unauthorized) {
    return (
      <LoginPage
        version={version}
        commit={commit}
        initialNotice={authNotice}
        themePreference={preference}
        resolvedTheme={resolved}
        onThemeChange={setPreference}
        onSubmitToken={handleLoginSubmit}
        onMockMutated={import.meta.env.DEV ? handleMockMutated : undefined}
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-kumo-canvas text-kumo-default">
      <header className="border-b border-kumo-line bg-kumo-base">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-1.5 px-3 py-3 sm:gap-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <a
              href="#/"
              className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-kumo-strong no-underline sm:gap-2 sm:text-base"
            >
              <AppMark
                size={20}
                className="shrink-0 text-kumo-brand"
              />
              <span className="truncate">MS365 E5 Renew</span>
            </a>
            {version && (
              <VersionBadge
                version={version}
                commit={commit}
                className="hidden sm:inline-flex"
              />
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <RefreshButton
              variant="ghost"
              size="sm"
              title={m.header.refresh}
              aria-label={m.header.refresh}
              loading={manualRefreshing}
              onClick={() => void handleManualRefresh()}
            />

            <Tooltip
              content={m.header.settings}
              render={
                <Button
                  variant="ghost"
                  size="sm"
                  shape="square"
                  icon={<GearSixIcon size={16} />}
                  aria-label={m.header.settings}
                  onClick={() => setSettingsOpen(true)}
                />
              }
            />

            <LanguageMenu />

            <ThemeMenu
              preference={preference}
              resolved={resolved}
              onChange={setPreference}
            />

            <GitHubButton />

            {import.meta.env.DEV && (
              <DevMockMenu onMutated={handleMockMutated} />
            )}

            {authRequired && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<SignOutIcon size={15} />}
                  onClick={handleLogout}
                  className="hidden sm:inline-flex"
                >
                  {m.header.logout}
                </Button>
                <Tooltip
                  content={m.header.logout}
                  render={
                    <Button
                      variant="secondary"
                      size="sm"
                      shape="square"
                      icon={<SignOutIcon size={15} />}
                      aria-label={m.header.logout}
                      onClick={handleLogout}
                      className="sm:hidden"
                    />
                  }
                />
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 content-start gap-5 px-4 py-6 sm:px-6">
        {refreshError !== null && (
          <Banner
            variant="error"
            size="sm"
            role="alert"
            icon={<WarningCircleIcon size={16} weight="fill" />}
            title={m.app.refreshFailed(formatApiError(refreshError, locale))}
            description={m.app.refreshFailedDesc}
            action={
              <Banner.Action onClick={() => void refreshActiveViews()}>
                {m.common.retry}
              </Banner.Action>
            }
          />
        )}

        {route.page === "overview" && overview?.accounts.length === 0 && (
          <AddAccountWizard
            firstRun
            existingNames={accountNames}
            onAdded={handleAccountAdded}
            onUnauthorized={handlePageUnauthorized}
          />
        )}

        {route.page === "overview" && overview?.accounts.length !== 0 && (
          <OverviewPage
            overview={overview}
            loading={overviewLoading}
            error={overviewError}
            nowMs={nowMs}
            busyAccount={busyAccount}
            onRetry={() => void fetchOverview()}
            onRunAccount={(name) => void handleRunAccount(name)}
            onPauseRequest={(name) => setPauseTarget(name)}
            onResumeAccount={(name) => void handleResumeAccount(name)}
            onEditRequest={setEditTarget}
            onDeleteRequest={setDeleteTarget}
          />
        )}

        {route.page === "account" && (
          <AccountDetailPage
            accountName={route.name}
            detail={detail}
            loading={detailLoading}
            error={detailError}
            nowMs={nowMs}
            busy={busyAccount === route.name}
            onRetry={() => void fetchAccountDetail(route.name)}
            onRun={(name) => void handleRunAccount(name)}
            onPauseRequest={(name) => setPauseTarget(name)}
            onResume={(name) => void handleResumeAccount(name)}
            onEditRequest={setEditTarget}
            onDeleteRequest={setDeleteTarget}
            reloadKey={accountReload}
            onUnauthorized={handlePageUnauthorized}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {route.page === "add" && (
          <AddAccountWizard
            firstRun={false}
            existingNames={accountNames}
            onAdded={handleAccountAdded}
            onUnauthorized={handlePageUnauthorized}
          />
        )}
      </main>

      <AppFooter />

      <PauseAccountDialog
        accountName={pauseTarget}
        submitting={pauseSubmitting}
        onClose={() => setPauseTarget(null)}
        onConfirm={handleConfirmPause}
      />
      <EditAccountDialog
        account={overview?.accounts.find((a) => a.name === editTarget) ?? null}
        onClose={() => setEditTarget(null)}
        onSaved={handleAccountSaved}
        onUnauthorized={handlePageUnauthorized}
      />
      <DeleteAccountDialog
        accountName={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={handleAccountDeleted}
        onUnauthorized={handlePageUnauthorized}
      />
      <SettingsDialog
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          // The account push card shows whether the global target has a channel.
          setAccountReload((n) => n + 1);
        }}
        onUnauthorized={handlePageUnauthorized}
      />
    </div>
  );
}

export function App() {
  return (
    <I18nProvider>
      <TooltipProvider delay={300}>
        <Toasty>
          <AppContent />
        </Toasty>
      </TooltipProvider>
    </I18nProvider>
  );
}
