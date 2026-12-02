import { WarningIcon } from "@phosphor-icons/react/dist/csr/Warning";
import { Banner } from "@cloudflare/kumo/components/banner";
import { useI18n } from "../i18n";
import { isSecurePage } from "../lib/seal";

/**
 * Shown above forms that send a password or client secret when the page is
 * served over plain HTTP. Sending still works; see "Accounts" in docs/api.md.
 */
export function InsecurePageBanner() {
  const { m } = useI18n();
  if (isSecurePage()) return null;
  return (
    <Banner
      variant="alert"
      icon={<WarningIcon size={18} weight="fill" />}
      title={m.insecureBanner.title}
      description={m.insecureBanner.description}
    />
  );
}
