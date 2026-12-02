import { useCallback, useEffect, useState, type ReactNode } from "react";
import { PaperPlaneTiltIcon } from "@phosphor-icons/react/dist/csr/PaperPlaneTilt";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Badge } from "@cloudflare/kumo/components/badge";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { Input } from "@cloudflare/kumo/components/input";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Link } from "@cloudflare/kumo/components/link";
import { SkeletonLine } from "@cloudflare/kumo/components/loader";
import { Select } from "@cloudflare/kumo/components/select";
import { Switch } from "@cloudflare/kumo/components/switch";
import { useKumoToastManager } from "@cloudflare/kumo/components/toast";
import { ApiError, api } from "../api/client";
import type {
  AccountNotify,
  GlobalNotifyUpdate,
  NotifyChannel,
  NotifyEvents,
  NotifyMode,
  NotifySettingsResponse,
  NotifySource,
  NotifyTarget,
  NotifyTestRequest,
  NotifyUpdate,
} from "../api/types";
import {
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  useI18n,
  type Locale,
} from "../i18n";
import {
  CHANNEL_NAMES,
  formatApiError,
  formatChannelResult,
} from "../i18n/errors";

const TELEGRAM_TOKEN_RE = /^[0-9]+:[A-Za-z0-9_-]+$/;
const TELEGRAM_CHAT_RE = /^(-?[0-9]+|@[A-Za-z][A-Za-z0-9_]{3,31})$/;

/** Saves part of one target; resolves to whether it was saved. */
type SaveTarget = (update: NotifyUpdate) => Promise<boolean>;
/** Sends a test with unsaved values on top of the saved target; saves nothing. */
type TestTarget = (body: NotifyTestRequest) => Promise<void>;

function isHttpUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return (u.protocol === "http:" || u.protocol === "https:") && u.host !== "";
  } catch {
    return false;
  }
}

/** Whether at least one channel is set up and switched on. */
function hasActiveChannel(t: NotifyTarget): boolean {
  return (t.bark.set && t.bark.enabled) || (t.telegram.set && t.telegram.enabled);
}

/** Runs one action at a time and tells which one is running. */
function useBusy<K extends string>() {
  const [busy, setBusy] = useState<K | null>(null);
  async function run<T>(kind: K, action: () => Promise<T>): Promise<T> {
    setBusy(kind);
    try {
      return await action();
    } finally {
      setBusy(null);
    }
  }
  return [busy, run] as const;
}

interface ChannelRowProps {
  channel: NotifyChannel;
  set: boolean;
  enabled: boolean;
  /** Describes the saved channel without its secret. */
  summary: string;
  editing: boolean;
  onEdit: () => void;
  save: SaveTarget;
  test: TestTarget;
  enableUpdate: (on: boolean) => NotifyUpdate;
  removeUpdate: NotifyUpdate;
  /** The editor, shown while editing. */
  children: ReactNode;
}

/** One channel: status, on/off switch, and test, edit and remove actions. */
function ChannelRow({
  channel,
  set,
  enabled,
  summary,
  editing,
  onEdit,
  save,
  test,
  enableUpdate,
  removeUpdate,
  children,
}: ChannelRowProps) {
  const { m } = useI18n();
  const n = m.notify;
  const name = CHANNEL_NAMES[channel];
  const [busy, run] = useBusy<"toggle" | "test" | "remove">();
  const [pendingOn, setPendingOn] = useState<boolean | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function toggle(on: boolean) {
    setPendingOn(on);
    await run("toggle", () => save(enableUpdate(on)));
    setPendingOn(null);
  }

  let actions: ReactNode;
  if (editing) {
    actions = children;
  } else if (confirming) {
    actions = (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-sm">{n.removeConfirm(name)}</span>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy !== null}
          onClick={() => setConfirming(false)}
        >
          {m.common.cancel}
        </Button>
        <Button
          size="sm"
          variant="destructive"
          loading={busy === "remove"}
          disabled={busy !== null && busy !== "remove"}
          onClick={() =>
            void run("remove", async () => {
              if (await save(removeUpdate)) setConfirming(false);
            })
          }
        >
          {n.remove}
        </Button>
      </div>
    );
  } else if (set) {
    actions = (
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="secondary"
          icon={<PaperPlaneTiltIcon size={16} />}
          loading={busy === "test"}
          disabled={busy !== null && busy !== "test"}
          onClick={() => void run("test", () => test({ channel }))}
        >
          {n.sendTest}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={onEdit}>
          {n.edit}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy !== null}
          onClick={() => setConfirming(true)}
        >
          {n.remove}
        </Button>
      </div>
    );
  } else {
    actions = (
      <div>
        <Button size="sm" variant="secondary" onClick={onEdit}>
          {n.setUp}
        </Button>
      </div>
    );
  }

  return (
    <section aria-label={name} className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-kumo-strong">{name}</h3>
          <p className="break-all text-xs text-kumo-subtle">
            {set ? summary : n.urlUnset}
          </p>
        </div>
        {set && (
          <Switch
            label={n.channelEnabled}
            checked={pendingOn ?? enabled}
            disabled={busy !== null}
            transitioning={busy === "toggle"}
            onCheckedChange={(on) => void toggle(on)}
          />
        )}
      </div>
      {actions}
    </section>
  );
}

interface EditorActionsProps {
  canTest: boolean;
  canSave: boolean;
  onTest: () => Promise<void>;
  onSave: () => Promise<boolean>;
  onCancel: () => void;
}

function EditorActions({ canTest, canSave, onTest, onSave, onCancel }: EditorActionsProps) {
  const { m } = useI18n();
  const [busy, run] = useBusy<"test" | "save">();
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span className="mr-auto text-xs text-kumo-subtle">{m.notify.testDraftHint}</span>
      <Button
        variant="secondary"
        icon={<PaperPlaneTiltIcon size={16} />}
        loading={busy === "test"}
        disabled={!canTest || busy === "save"}
        onClick={() => void run("test", onTest)}
      >
        {m.notify.sendTest}
      </Button>
      <Button variant="ghost" disabled={busy !== null} onClick={onCancel}>
        {m.common.cancel}
      </Button>
      <Button
        variant="primary"
        loading={busy === "save"}
        disabled={!canSave || busy === "test"}
        onClick={() => void run("save", onSave)}
      >
        {m.common.save}
      </Button>
    </div>
  );
}

interface ChannelEditorProps {
  target: NotifyTarget;
  save: SaveTarget;
  test: TestTarget;
  onDirtyChange: (channel: NotifyChannel, dirty: boolean) => void;
}

function BarkRow({ target, save, test, onDirtyChange }: ChannelEditorProps) {
  const { m } = useI18n();
  const n = m.notify;
  const saved = target.bark;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const url = text.trim();
  const invalid = url !== "" && !isHttpUrl(url);
  // An empty field keeps the saved URL.
  const draft: NotifyUpdate = url ? { bark_url: url } : {};
  const dirty = editing && url !== "";

  useEffect(() => onDirtyChange("bark", dirty), [dirty, onDirtyChange]);

  function close() {
    setEditing(false);
    setText("");
  }

  return (
    <ChannelRow
      channel="bark"
      set={saved.set}
      enabled={saved.enabled}
      summary={saved.hint || n.urlConfiguredPlaceholder}
      editing={editing}
      onEdit={() => setEditing(true)}
      save={save}
      test={test}
      enableUpdate={(on) => ({ bark_enabled: on })}
      removeUpdate={{ bark_url: "" }}
    >
      <Input
        type="url"
        label={n.barkLabel}
        description={saved.set ? n.urlConfigured : undefined}
        placeholder={saved.set ? saved.hint || n.urlConfiguredPlaceholder : n.barkPlaceholder}
        value={text}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        error={invalid ? { message: n.urlInvalid, match: true as const } : undefined}
      />
      <EditorActions
        canTest={!invalid && (url !== "" || saved.set)}
        canSave={url !== "" && !invalid}
        onTest={() => test({ channel: "bark", ...draft })}
        onSave={async () => {
          const ok = await save(draft);
          if (ok) close();
          return ok;
        }}
        onCancel={close}
      />
    </ChannelRow>
  );
}

function TelegramRow({ target, save, test, onDirtyChange }: ChannelEditorProps) {
  const { m } = useI18n();
  const n = m.notify;
  const saved = target.telegram;
  const [editing, setEditing] = useState(false);
  const [token, setToken] = useState("");
  const [chat, setChat] = useState("");
  const [apiUrl, setApiUrl] = useState("");

  const tokenText = token.trim();
  const chatText = chat.trim();
  const apiText = apiUrl.trim().replace(/\/+$/, "");
  // An empty token field keeps the saved token.
  const hasToken = tokenText !== "" || saved.set;
  let tokenError: string | undefined;
  if (tokenText && !TELEGRAM_TOKEN_RE.test(tokenText)) tokenError = n.telegramTokenInvalid;
  else if (chatText && !hasToken) tokenError = n.telegramNeedsToken;
  let chatError: string | undefined;
  if (chatText && !TELEGRAM_CHAT_RE.test(chatText)) chatError = n.telegramChatInvalid;
  else if (!chatText && (tokenText || saved.set)) chatError = n.telegramNeedsChat;
  const apiError = apiText && !isHttpUrl(apiText) ? n.urlInvalid : undefined;
  const complete =
    hasToken && chatText !== "" && !tokenError && !chatError && !apiError;

  const changes: NotifyUpdate = {};
  if (tokenText) changes.telegram_bot_token = tokenText;
  if (chatText !== saved.chat_id) changes.telegram_chat_id = chatText;
  if (apiText !== saved.api_url) changes.telegram_api_url = apiText;
  const changed = Object.keys(changes).length > 0;
  const dirty = editing && changed;

  useEffect(() => onDirtyChange("telegram", dirty), [dirty, onDirtyChange]);

  function open() {
    setToken("");
    setChat(saved.chat_id);
    setApiUrl(saved.api_url);
    setEditing(true);
  }

  function close() {
    setEditing(false);
    setToken("");
  }

  const fieldError = (message: string | undefined) =>
    message ? { message, match: true as const } : undefined;

  return (
    <ChannelRow
      channel="telegram"
      set={saved.set}
      enabled={saved.enabled}
      summary={n.telegramSummary(saved.chat_id)}
      editing={editing}
      onEdit={open}
      save={save}
      test={test}
      enableUpdate={(on) => ({ telegram_enabled: on })}
      removeUpdate={{ telegram_bot_token: "", telegram_chat_id: "", telegram_api_url: "" }}
    >
      <p className="text-xs text-kumo-subtle">{n.telegramHelp}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Input
          label={n.telegramTokenLabel}
          description={saved.set ? n.tokenConfigured : undefined}
          placeholder={
            saved.set
              ? saved.token_hint || n.urlConfiguredPlaceholder
              : n.telegramTokenPlaceholder
          }
          value={token}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setToken(e.target.value)}
          error={fieldError(tokenError)}
        />
        <Input
          label={n.telegramChatLabel}
          placeholder={n.telegramChatPlaceholder}
          value={chat}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => setChat(e.target.value)}
          error={fieldError(chatError)}
        />
      </div>
      <Input
        type="url"
        label={n.telegramApiLabel}
        description={n.telegramApiDesc}
        placeholder={n.telegramApiPlaceholder}
        value={apiUrl}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => setApiUrl(e.target.value)}
        error={fieldError(apiError)}
      />
      <EditorActions
        canTest={complete}
        canSave={complete && changed}
        onTest={() => test({ channel: "telegram", ...changes })}
        onSave={async () => {
          const ok = await save(changes);
          if (ok) close();
          return ok;
        }}
        onCancel={close}
      />
    </ChannelRow>
  );
}

interface ChannelListProps {
  target: NotifyTarget;
  save: SaveTarget;
  test: TestTarget;
  /** Called when an open editor starts or stops holding unsaved input. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Each channel is saved, switched and tested on its own. */
function ChannelList({ target, save, test, onDirtyChange }: ChannelListProps) {
  const [dirty, setDirty] = useState<Partial<Record<NotifyChannel, boolean>>>({});
  const anyDirty = Object.values(dirty).some(Boolean);

  useEffect(() => {
    onDirtyChange?.(anyDirty);
  }, [anyDirty, onDirtyChange]);

  const markDirty = useCallback((channel: NotifyChannel, d: boolean) => {
    setDirty((prev) => (prev[channel] === d ? prev : { ...prev, [channel]: d }));
  }, []);

  const props = { target, save, test, onDirtyChange: markDirty };
  return (
    <div className="max-w-2xl divide-y divide-kumo-hairline">
      <BarkRow {...props} />
      <TelegramRow {...props} />
    </div>
  );
}

/** Event switches; each change is saved right away. */
function EventSwitches({ saved, save }: { saved: NotifyEvents; save: SaveTarget }) {
  const { m } = useI18n();
  const n = m.notify;
  const [pending, setPending] = useState<NotifyEvents | null>(null);
  const shown = pending ?? saved;
  const items: Array<{ key: keyof NotifyEvents; label: string }> = [
    { key: "paused", label: n.eventPaused },
    { key: "resumed", label: n.eventResumed },
    { key: "resume_failed", label: n.eventResumeFailed },
  ];

  async function toggle(key: keyof NotifyEvents, on: boolean) {
    const next = { ...shown, [key]: on };
    setPending(next);
    await save({ events: next });
    setPending(null);
  }

  return (
    <Switch.Group legend={n.eventsLegend} description={n.eventsDesc}>
      {items.map(({ key, label }) => (
        <Switch.Item
          key={key}
          label={label}
          checked={shown[key]}
          disabled={pending !== null}
          onCheckedChange={(on) => void toggle(key, on)}
        />
      ))}
    </Switch.Group>
  );
}

/** Push language; a change is saved right away. */
function PushLanguage({
  saved,
  save,
}: {
  saved: Locale;
  save: (locale: Locale) => Promise<boolean>;
}) {
  const { m } = useI18n();
  const [pending, setPending] = useState<Locale | null>(null);

  async function change(next: Locale) {
    setPending(next);
    await save(next);
    setPending(null);
  }

  return (
    <div className="grid gap-1 sm:max-w-xs">
      <Select
        label={m.notify.pushLanguageLabel}
        value={pending ?? saved}
        disabled={pending !== null}
        renderValue={(v: Locale) => LOCALE_NAMES[v]}
        onValueChange={(v) => {
          if (isLocale(v) && v !== saved) void change(v);
        }}
      >
        {LOCALES.map((loc) => (
          <Select.Option key={loc} value={loc}>
            {LOCALE_NAMES[loc]}
          </Select.Option>
        ))}
      </Select>
      <p className="text-xs text-kumo-subtle">{m.notify.pushLanguageDesc}</p>
    </div>
  );
}

/** Loads the notification settings and saves or tests them with toasts. */
function useNotifySettings(
  reloadKey: number,
  onUnauthorized: (err: ApiError) => void,
) {
  const { locale, m } = useI18n();
  const toasts = useKumoToastManager();
  const [data, setData] = useState<NotifySettingsResponse | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      try {
        setData(await api.getNotify(signal));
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

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, reloadKey]);

  function reportError(title: string, err: unknown) {
    if (err instanceof ApiError && err.status === 401) {
      onUnauthorized(err);
      return;
    }
    toasts.add({
      variant: "error",
      title,
      description: formatApiError(err, locale),
    });
  }

  async function save(
    accountName: string | undefined,
    request: () => Promise<NotifySettingsResponse>,
  ): Promise<boolean> {
    try {
      setData(await request());
      toasts.add({
        variant: "success",
        title: accountName
          ? m.notify.savedAccountToast(accountName)
          : m.notify.savedGlobalToast,
      });
      return true;
    } catch (err) {
      reportError(
        accountName
          ? m.notify.saveAccountFailed(accountName)
          : m.notify.saveGlobalFailed,
        err,
      );
      return false;
    }
  }

  /** Sends a test with the form's unsaved values; nothing is saved. */
  async function sendTest(accountName: string | undefined, body: NotifyTestRequest) {
    try {
      const { results } = await api.testNotify({ ...body, account: accountName });
      const ok = results.every((r) => r.ok);
      toasts.add({
        variant: ok ? "success" : "error",
        title: ok
          ? accountName
            ? m.notify.testAccountSent(accountName)
            : m.notify.testGlobalSent
          : accountName
            ? m.notify.testAccountPartialFail(accountName)
            : m.notify.testGlobalPartialFail,
        description: results
          .map((r) => formatChannelResult(r, locale))
          .join(m.common.listSeparator),
      });
    } catch (err) {
      reportError(
        accountName
          ? m.notify.testAccountFailed(accountName)
          : m.notify.testGlobalFailed,
        err,
      );
    }
  }

  return { data, error, reload: () => void load(), save, sendTest };
}

/** Settings still read from config.yaml until the first save. */
function ConfigSourceBanner({ source }: { source: NotifySource }) {
  const { m } = useI18n();
  if (source !== "config") return null;
  return (
    <Banner
      title={m.notify.configSourceTitle}
      description={m.notify.configSourceDesc}
    />
  );
}

function RefreshError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { locale, m } = useI18n();
  return (
    <Banner
      variant="error"
      size="sm"
      role="alert"
      icon={<WarningCircleIcon size={16} weight="fill" />}
      title={m.notify.refreshErrorTitle(
        formatApiError(error, locale, m.notify.loadFailed),
      )}
      action={<Banner.Action onClick={onRetry}>{m.common.retry}</Banner.Action>}
    />
  );
}

function LoadingOrError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { locale, m } = useI18n();
  if (error !== null) {
    return (
      <Banner
        variant="error"
        icon={<WarningCircleIcon size={18} weight="fill" />}
        title={m.notify.cannotLoadTitle}
        description={formatApiError(error, locale, m.notify.loadFailed)}
        action={<Banner.Action onClick={onRetry}>{m.common.retry}</Banner.Action>}
      />
    );
  }
  return (
    <div className="grid gap-3" aria-busy="true" aria-label={m.notify.loadingAria}>
      <SkeletonLine />
      <SkeletonLine />
    </div>
  );
}

interface GlobalNotifyCardProps {
  onUnauthorized: (err: ApiError) => void;
  /** Called when a channel editor starts or stops holding unsaved input. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** The global channels, events and language that accounts use by default. */
export function GlobalNotifyCard({ onUnauthorized, onDirtyChange }: GlobalNotifyCardProps) {
  const { m } = useI18n();
  // Loaded once per mount; the settings dialog mounts it on every open.
  const { data, error, reload, save, sendTest } = useNotifySettings(0, onUnauthorized);
  const saveGlobal = (update: GlobalNotifyUpdate) =>
    save(undefined, () => api.updateGlobalNotify(update));

  // `isolate` keeps the inputs' z-index inside the card, so popups portaled
  // to body are not painted under them.
  return (
    <div className="isolate grid gap-3">
      {data && error !== null && <RefreshError error={error} onRetry={reload} />}
      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-kumo-strong">
            {m.notify.globalHeading}
          </h2>
          <span className="text-xs text-kumo-subtle">
            {m.notify.globalSubtitle}
          </span>
        </LayerCard.Secondary>
        <LayerCard.Primary className="grid gap-5">
          <p className="text-sm text-kumo-subtle">{m.notify.globalIntro}</p>
          {data ? (
            <>
              <ConfigSourceBanner source={data.source} />
              <ChannelList
                target={data.global}
                save={saveGlobal}
                test={(body) => sendTest(undefined, body)}
                onDirtyChange={onDirtyChange}
              />
              <EventSwitches saved={data.global.events} save={saveGlobal} />
              <PushLanguage
                saved={data.locale}
                save={(locale) => saveGlobal({ locale })}
              />
            </>
          ) : (
            <LoadingOrError error={error} onRetry={reload} />
          )}
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

interface AccountNotifyCardProps {
  accountName: string;
  reloadKey: number;
  onUnauthorized: (err: ApiError) => void;
  onOpenSettings: () => void;
}

/** One account's notifications: follow the global target, off, or its own. */
export function AccountNotifyCard({
  accountName,
  reloadKey,
  onUnauthorized,
  onOpenSettings,
}: AccountNotifyCardProps) {
  const { m } = useI18n();
  const { data, error, reload, save, sendTest } = useNotifySettings(
    reloadKey,
    onUnauthorized,
  );
  const account = data?.accounts.find((a) => a.name === accountName);
  const modeLabels: Record<NotifyMode, string> = {
    inherit: m.notify.modeInherit,
    off: m.notify.modeOff,
    custom: m.notify.modeCustom,
  };

  return (
    <div className="isolate grid gap-3">
      {data && error !== null && <RefreshError error={error} onRetry={reload} />}
      <LayerCard>
        <LayerCard.Secondary className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-kumo-strong">
            {m.notify.accountHeading}
          </h2>
          {account && (
            <Badge variant={account.mode === "off" ? "outline" : "neutral"}>
              {modeLabels[account.mode]}
            </Badge>
          )}
        </LayerCard.Secondary>
        <LayerCard.Primary className="grid gap-5">
          {!data ? (
            <LoadingOrError error={error} onRetry={reload} />
          ) : !account ? (
            <p className="text-sm text-kumo-subtle">{m.notify.accountNotFound}</p>
          ) : (
            <>
              <ConfigSourceBanner source={data.source} />
              <AccountFields
                key={account.name}
                account={account}
                global={data.global}
                save={(mode, update) =>
                  save(account.name, () =>
                    api.updateAccountNotify(account.name, mode, update),
                  )
                }
                test={(body) => sendTest(account.name, body)}
                onOpenSettings={onOpenSettings}
              />
            </>
          )}
        </LayerCard.Primary>
      </LayerCard>
    </div>
  );
}

interface AccountFieldsProps {
  account: AccountNotify;
  global: NotifyTarget;
  save: (mode: NotifyMode, update: NotifyUpdate) => Promise<boolean>;
  test: TestTarget;
  onOpenSettings: () => void;
}

function AccountFields({ account, global, save, test, onOpenSettings }: AccountFieldsProps) {
  const { m } = useI18n();
  const n = m.notify;
  const modeLabels: Record<NotifyMode, string> = {
    inherit: n.modeInherit,
    off: n.modeOff,
    custom: n.modeCustom,
  };
  const own = account.target;
  const [pendingMode, setPendingMode] = useState<NotifyMode | null>(null);
  const mode = pendingMode ?? account.mode;
  const saveOwn: SaveTarget = (update) => save("custom", update);

  // A mode change is saved right away.
  async function changeMode(next: NotifyMode) {
    setPendingMode(next);
    // An account that never had its own channels starts from the global
    // event choice instead of all events off.
    const update: NotifyUpdate =
      next === "custom" && !own.bark.set && !own.telegram.set
        ? { events: global.events }
        : {};
    await save(next, update);
    setPendingMode(null);
  }

  return (
    <>
      <div className="grid gap-2 sm:max-w-xs">
        <Select
          label={n.modeLabel}
          value={mode}
          disabled={pendingMode !== null}
          renderValue={(v: NotifyMode) => modeLabels[v]}
          onValueChange={(v) => {
            if (v && v !== account.mode) void changeMode(v as NotifyMode);
          }}
        >
          <Select.Option value="inherit">{modeLabels.inherit}</Select.Option>
          <Select.Option value="off">{modeLabels.off}</Select.Option>
          <Select.Option value="custom">{modeLabels.custom}</Select.Option>
        </Select>
      </div>
      {mode === "inherit" && (
        <p className="text-sm text-kumo-subtle">
          {hasActiveChannel(global) ? n.inheritDesc : n.inheritDescNoChannel}{" "}
          <Link render={<button type="button" onClick={onOpenSettings} />}>
            {n.editGlobalLink}
          </Link>
        </p>
      )}
      {mode === "off" && <p className="text-sm text-kumo-subtle">{n.offDesc}</p>}
      {mode === "custom" && (
        <>
          {!hasActiveChannel(own) && (
            <p className="text-sm text-kumo-subtle">{n.customNoChannel}</p>
          )}
          <ChannelList target={own} save={saveOwn} test={test} />
          <EventSwitches saved={own.events} save={saveOwn} />
        </>
      )}
    </>
  );
}
