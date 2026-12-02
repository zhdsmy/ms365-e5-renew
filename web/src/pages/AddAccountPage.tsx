import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowLeft";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Badge } from "@cloudflare/kumo/components/badge";
import { Banner } from "@cloudflare/kumo/components/banner";
import { Button } from "@cloudflare/kumo/components/button";
import { Collapsible } from "@cloudflare/kumo/components/collapsible";
import { Input } from "@cloudflare/kumo/components/input";
import { LayerCard } from "@cloudflare/kumo/components/layer-card";
import { Link } from "@cloudflare/kumo/components/link";
import { SkeletonLine } from "@cloudflare/kumo/components/loader";
import { Radio } from "@cloudflare/kumo/components/radio";
import { api, ApiError } from "../api/client";
import type { AccountSummary, AuthType, EndpointsResponse } from "../api/types";
import { AccountRoles } from "../components/AccountRoles";
import { AccountSaveError } from "../components/AccountSaveError";
import { InsecurePageBanner } from "../components/InsecurePageBanner";
import { PageCrumbs } from "../components/PageCrumbs";
import { richText, useI18n } from "../i18n";
import { formatApiError } from "../i18n/errors";
import {
  checkDraft,
  draftComplete,
  emptyDraft,
  type AccountDraft,
} from "../lib/accountForm";
import { getSignInFixes, signInFixLabel } from "../lib/signInFixes";

const ADMIN_CENTER_URL = "https://admin.microsoft.com";
const ENTRA_URL = "https://entra.microsoft.com";

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} target="_blank" rel="noopener noreferrer">
      {children}
      <Link.ExternalIcon />
    </Link>
  );
}

function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="grid list-decimal gap-2 pl-5 text-kumo-default marker:text-kumo-subtle">
      {children}
    </ol>
  );
}

function Mono({ children }: { children: ReactNode }) {
  return <code className="font-mono break-words">{children}</code>;
}

/** Shown in place of endpoint data while it loads or after it failed. */
function EndpointsPending({
  what,
  error,
  onRetry,
}: {
  what: string;
  error: unknown;
  onRetry: () => void;
}) {
  const { locale, m } = useI18n();
  if (error !== null) {
    return (
      <Banner
        variant="error"
        icon={<WarningCircleIcon size={18} weight="fill" />}
        title={m.addAccount.cannotLoad(what)}
        description={formatApiError(error, locale, m.addAccount.loadEndpointsFailed)}
        action={<Banner.Action onClick={onRetry}>{m.common.retry}</Banner.Action>}
      />
    );
  }
  return (
    <div className="grid gap-2" aria-busy="true" aria-label={m.addAccount.loadingAria(what)}>
      <SkeletonLine />
      <SkeletonLine />
    </div>
  );
}

interface AddAccountWizardProps {
  /** No account yet: the wizard is the overview, without breadcrumbs. */
  firstRun: boolean;
  /** Accounts already added, to warn about a duplicate name. */
  existingNames: string[];
  /** Called after an account is added. */
  onAdded: (account: AccountSummary) => void;
  onUnauthorized: (err: ApiError) => void;
}

/** Adding an account, one step at a time; the last step adds it. */
export function AddAccountWizard({
  firstRun,
  existingNames,
  onAdded,
  onUnauthorized,
}: AddAccountWizardProps) {
  const { locale, m } = useI18n();
  const a = m.addAccount;
  const ed = m.editAccountDialog;
  const steps = a.steps;
  const lastStep = steps.length - 1;

  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<AccountDraft>(() => emptyDraft());
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<Error | null>(null);
  const [endpoints, setEndpoints] = useState<EndpointsResponse | null>(null);
  const [endpointsError, setEndpointsError] = useState<unknown>(null);
  const stepRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const stepChanged = useRef(false);

  const mode = draft.auth;
  const isPassword = mode === "password";

  const loadEndpoints = useCallback(
    async (signal?: AbortSignal) => {
      setEndpointsError(null);
      try {
        setEndpoints(await api.getEndpoints(signal));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError && err.status === 401) {
          onUnauthorized(err);
          return;
        }
        setEndpointsError(err);
      }
    },
    [onUnauthorized],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadEndpoints(controller.signal);
    return () => controller.abort();
  }, [loadEndpoints]);

  // After a step change, bring the new step into view and move focus to its
  // title so keyboard and screen reader users land on the new content.
  useEffect(() => {
    if (!stepChanged.current) return;
    const section = stepRef.current;
    if (section && section.getBoundingClientRect().top < 0) {
      section.scrollIntoView({ block: "start" });
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [step]);

  function goTo(index: number) {
    stepChanged.current = true;
    setStep(index);
  }

  const issues = useMemo(
    () => checkDraft(draft, existingNames, locale),
    [draft, existingNames, locale],
  );
  const complete = draftComplete(draft, issues);

  const counts = {
    password: endpoints?.counts.password ?? 0,
    clientSecret: endpoints?.counts.client_secret ?? 0,
  };
  const permissions = endpoints
    ? isPassword
      ? endpoints.permissions.password
      : endpoints.permissions.client_secret
    : null;
  const signInFixes = useMemo(() => getSignInFixes(locale), [locale]);

  function update<K extends keyof AccountDraft>(key: K, value: AccountDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
  }

  function fieldError(message: string | undefined) {
    return message ? { message, match: true as const } : undefined;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!complete || submitting) return;
    setSubmitting(true);
    setSaveError(null);
    try {
      const account = await api.addAccount(
        {
          name: draft.name.trim(),
          auth: draft.auth,
          username: draft.username.trim(),
          client_id: draft.clientId.trim(),
          tenant: draft.tenant.trim(),
        },
        draft.secret,
      );
      setDraft(emptyDraft(draft.auth));
      onAdded(account);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onUnauthorized(err);
        return;
      }
      setSaveError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSubmitting(false);
    }
  }

  const backButton = (
    <Button
      type="button"
      variant="secondary"
      icon={<ArrowLeftIcon size={15} />}
      disabled={submitting}
      onClick={() => goTo(step - 1)}
    >
      {a.prevStep}
    </Button>
  );

  const permType = isPassword ? a.delegatedPermissions : a.applicationPermissions;
  const adminCenter = (
    <ExternalLink href={ADMIN_CENTER_URL}>{a.adminCenterLink}</ExternalLink>
  );
  const entra = <ExternalLink href={ENTRA_URL}>{a.entraLink}</ExternalLink>;
  const docs = (
    <ExternalLink href={a.securityDefaultsDocUrl}>{a.msDocsLink}</ExternalLink>
  );

  const content: ReactNode[] = [
    <>
      <p>{a.step1Intro}</p>
      <AccountRoles />
    </>,

    <>
      <Radio.Group
        legend={a.authLegend}
        appearance="card"
        value={mode}
        onValueChange={(value) => update("auth", value as AuthType)}
        description={a.authDesc}
      >
        <Radio.Item
          value="password"
          label={a.authPasswordLabel}
          description={a.authPasswordDesc(counts.password)}
        />
        <Radio.Item
          value="client_secret"
          label={a.authSecretLabel}
          description={a.authSecretDesc(counts.clientSecret)}
        />
      </Radio.Group>
      {endpoints?.source === "example" && (
        <Banner
          variant="alert"
          icon={<WarningCircleIcon size={18} weight="fill" />}
          description={a.exampleCatalogNote(endpoints.counts.password)}
        />
      )}
    </>,

    <>
      {isPassword ? (
        <Steps>
          <li>
            {richText(a.step3Password1, {
              adminCenter,
              exampleUser: <Mono>{a.exampleRefreshUser}</Mono>,
            })}
          </li>
          <li>{a.step3Password2}</li>
          <li>{richText(a.step3Password3, { entra })}</li>
          <li>{a.step3Password4}</li>
        </Steps>
      ) : (
        <Steps>
          <li>{a.step3Secret1}</li>
          <li>
            {richText(a.step3Secret2, {
              usersPath: <Mono>{a.exampleUsersPath}</Mono>,
            })}
          </li>
        </Steps>
      )}
      {isPassword && (
        <Banner
          variant="alert"
          icon={<WarningCircleIcon size={18} weight="fill" />}
          title={a.step3MfaBannerTitle}
          description={<span>{richText(a.step3MfaBannerDesc, { docs })}</span>}
        />
      )}
    </>,

    <Steps>
      <li>{richText(a.step4Item1, { entra })}</li>
      <li>{richText(a.step4Item2, { appName: <Mono>ms365-e5-renew</Mono> })}</li>
      <li>{a.step4Item3}</li>
      {isPassword ? <li>{a.step4Password4}</li> : <li>{a.step4Secret4}</li>}
    </Steps>,

    <>
      <Steps>
        <li>{a.step5Item1(permType)}</li>
        <li>{a.step5Item2(permissions?.length ?? 0)}</li>
        <li>{a.step5Item3}</li>
      </Steps>
      {permissions ? (
        <div className="grid gap-2">
          <span className="text-xs text-kumo-subtle">
            {a.step5ListCaption(permType)}
          </span>
          <ul className="flex flex-wrap gap-1.5" aria-label={a.step5ListAria}>
            {permissions.map((p) => (
              <li key={p}>
                <Badge variant="outline">
                  <span className="font-mono">{p}</span>
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <EndpointsPending
          what={a.permissionsThing}
          error={endpointsError}
          onRetry={() => void loadEndpoints()}
        />
      )}
    </>,

    <>
      <p>{isPassword ? a.step6IntroPassword : a.step6IntroClientSecret}</p>
      <form
        onSubmit={(e) => void handleSubmit(e)}
        aria-label={a.formAria}
        className="grid gap-4"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={a.nameLabel}
            placeholder="main"
            value={draft.name}
            onChange={(e) => update("name", e.target.value)}
            description={a.nameDesc}
            error={fieldError(issues.name)}
            disabled={submitting}
            autoComplete="off"
            spellCheck={false}
            passwordManagerIgnore
          />
          <Input
            label={isPassword ? ed.usernamePasswordLabel : ed.usernameAppLabel}
            placeholder={a.exampleRefreshUser}
            value={draft.username}
            onChange={(e) => update("username", e.target.value)}
            description={a.usernameDesc}
            error={fieldError(issues.username)}
            disabled={submitting}
            autoComplete="off"
            spellCheck={false}
            passwordManagerIgnore
          />
          <Input
            label={ed.clientIdLabel}
            placeholder="00000000-0000-0000-0000-000000000000"
            value={draft.clientId}
            onChange={(e) => update("clientId", e.target.value)}
            description={a.clientIdDesc}
            error={fieldError(issues.clientId)}
            disabled={submitting}
            autoComplete="off"
            spellCheck={false}
            passwordManagerIgnore
          />
          <Input
            label={a.tenantOptionalLabel}
            placeholder={
              isPassword ? a.tenantPlaceholderPassword : a.tenantPlaceholderSecret
            }
            value={draft.tenant}
            onChange={(e) => update("tenant", e.target.value)}
            description={isPassword ? a.tenantDescPassword : a.tenantDescSecret}
            error={fieldError(issues.tenant)}
            disabled={submitting}
            autoComplete="off"
            spellCheck={false}
            passwordManagerIgnore
          />
          <Input
            type="password"
            label={isPassword ? a.secretLabelPassword : a.secretLabelSecret}
            value={draft.secret}
            onChange={(e) => update("secret", e.target.value)}
            description={isPassword ? a.secretDescPassword : a.secretDescSecret}
            error={fieldError(issues.secret)}
            disabled={submitting}
            autoComplete="new-password"
            spellCheck={false}
            passwordManagerIgnore
          />
        </div>

        <InsecurePageBanner />
        {saveError && <AccountSaveError error={saveError} />}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-kumo-hairline pt-4">
          {backButton}
          <div className="flex flex-wrap items-center justify-end gap-3">
            {!complete && (
              <span className="text-xs text-kumo-subtle">
                {isPassword
                  ? a.incompleteHintPassword
                  : a.incompleteHintClientSecret}
              </span>
            )}
            <Button
              type="submit"
              variant="primary"
              disabled={!complete}
              loading={submitting}
            >
              {a.submitBtn}
            </Button>
          </div>
        </div>
      </form>
      <p className="text-kumo-subtle">{a.afterAddNote}</p>
      <Collapsible.Root>
        <Collapsible.DefaultTrigger>{a.troubleshootingTrigger}</Collapsible.DefaultTrigger>
        <Collapsible.DefaultPanel>
          <div className="grid gap-3 text-sm">
            <dl className="grid">
              {signInFixes.map((item) => {
                const label = signInFixLabel(item);
                return (
                  <div
                    key={label}
                    className="grid gap-1 border-t border-kumo-line py-3 first:border-t-0 first:pt-0 last:pb-0 sm:grid-cols-[13rem_1fr] sm:gap-4"
                  >
                    <dt className="grid content-start gap-0.5">
                      <span className="font-mono text-xs text-kumo-subtle">{label}</span>
                      <span className="font-semibold text-kumo-strong">{item.reason}</span>
                    </dt>
                    <dd className="text-kumo-default">{item.fix}</dd>
                  </div>
                );
              })}
            </dl>
            <p className="text-kumo-subtle">{a.troubleshootingFooter}</p>
          </div>
        </Collapsible.DefaultPanel>
      </Collapsible.Root>
    </>,
  ];

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5">
      {!firstRun && <PageCrumbs current={a.crumb} />}

      <LayerCard>
        <LayerCard.Secondary className="grid gap-0.5">
          <h1 className="text-base font-semibold text-kumo-strong">
            {firstRun ? a.firstRunHeading : a.heading}
          </h1>
          <span className="text-xs text-kumo-subtle">{a.subtitle}</span>
        </LayerCard.Secondary>
        <LayerCard.Primary>
          <nav aria-label={a.stepsNavAria}>
            <ol className="grid grid-cols-1 gap-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
              {steps.map((title, i) => (
                <li key={i}>
                  <Button
                    variant={i === step ? "secondary" : "ghost"}
                    size="sm"
                    className="h-auto min-h-8 w-full justify-start py-1.5 text-left"
                    aria-current={i === step ? "step" : undefined}
                    disabled={submitting}
                    onClick={() => goTo(i)}
                  >
                    <span className="shrink-0 tabular-nums text-kumo-subtle">
                      {i + 1}
                    </span>
                    <span
                      className={`min-w-0 leading-snug ${i === step ? "font-semibold" : ""}`}
                    >
                      {title}
                    </span>
                  </Button>
                </li>
              ))}
            </ol>
          </nav>
        </LayerCard.Primary>
      </LayerCard>

      <section
        ref={stepRef}
        aria-labelledby="add-step-title"
        className="scroll-mt-4"
      >
        <LayerCard>
          <LayerCard.Secondary className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2
              id="add-step-title"
              ref={headingRef}
              tabIndex={-1}
              className="text-base font-semibold text-kumo-strong outline-none"
            >
              {step + 1}. {steps[step]}
            </h2>
            <span className="text-xs tabular-nums text-kumo-subtle">
              {a.stepProgress(step + 1, steps.length)}
            </span>
          </LayerCard.Secondary>
          <LayerCard.Primary className="grid gap-4 text-sm text-wrap">
            {content[step]}
            {step < lastStep && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-kumo-hairline pt-4">
                {step > 0 ? backButton : <span />}
                <Button variant="primary" onClick={() => goTo(step + 1)}>
                  {a.nextStep(steps[step + 1])}
                </Button>
              </div>
            )}
          </LayerCard.Primary>
        </LayerCard>
      </section>
    </div>
  );
}
