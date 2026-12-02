import { WarningCircleIcon } from "@phosphor-icons/react/dist/csr/WarningCircle";
import { Banner } from "@cloudflare/kumo/components/banner";
import { ApiError } from "../api/client";
import { useI18n } from "../i18n";
import { formatApiError } from "../i18n/errors";
import { SignInFixHint } from "./SignInFixHint";

/** Why adding or changing an account failed. Nothing was saved. */
export function AccountSaveError({ error }: { error: Error }) {
  const { locale, m } = useI18n();
  const signIn = error instanceof ApiError && error.code === "sign_in_failed";
  const title = !signIn
    ? m.accountSaveError.saveFailed
    : error.status === 422
      ? m.accountSaveError.signInRejected
      : m.accountSaveError.signInUnavailable;
  const descriptionText = formatApiError(error, locale);
  const fixProbe =
    signIn && typeof error.params?.code === "string"
      ? error.params.code
      : descriptionText;

  return (
    <Banner
      variant="error"
      role="alert"
      icon={<WarningCircleIcon size={18} weight="fill" />}
      title={title}
      description={
        <span className="grid gap-1">
          <span>{descriptionText}</span>
          {signIn && <SignInFixHint text={fixProbe} />}
        </span>
      }
    />
  );
}
