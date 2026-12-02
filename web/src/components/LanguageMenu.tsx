import { GlobeIcon } from "@phosphor-icons/react/dist/csr/Globe";
import { Button } from "@cloudflare/kumo/components/button";
import { DropdownMenu } from "@cloudflare/kumo/components/dropdown";
import { Tooltip } from "@cloudflare/kumo/components/tooltip";
import {
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  useI18n,
} from "../i18n";

export function LanguageMenu() {
  const { locale, setLocale, m } = useI18n();

  return (
    <DropdownMenu>
      <Tooltip
        content={m.languageMenu.tooltip(LOCALE_NAMES[locale])}
        render={
          <DropdownMenu.Trigger
            render={
              <Button
                variant="ghost"
                size="sm"
                shape="square"
                icon={<GlobeIcon size={16} />}
                aria-label={m.languageMenu.ariaLabel}
              />
            }
          />
        }
      />
      <DropdownMenu.Content align="end">
        <DropdownMenu.Group>
          <DropdownMenu.Label>{m.languageMenu.label}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={locale}
            onValueChange={(value) => {
              if (isLocale(value)) {
                setLocale(value);
              }
            }}
          >
            {LOCALES.map((loc) => (
              <DropdownMenu.RadioItem key={loc} value={loc}>
                {LOCALE_NAMES[loc]}
                <DropdownMenu.RadioItemIndicator />
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Group>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
