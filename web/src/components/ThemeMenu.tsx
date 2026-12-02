import { MonitorIcon } from "@phosphor-icons/react/dist/csr/Monitor";
import { MoonIcon } from "@phosphor-icons/react/dist/csr/Moon";
import { SunIcon } from "@phosphor-icons/react/dist/csr/Sun";
import { Button } from "@cloudflare/kumo/components/button";
import { DropdownMenu } from "@cloudflare/kumo/components/dropdown";
import { Tooltip } from "@cloudflare/kumo/components/tooltip";
import { useI18n } from "../i18n";
import type { ResolvedTheme, ThemePreference } from "../lib/theme";

interface ThemeMenuProps {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  onChange: (next: ThemePreference) => void;
}

export function ThemeMenu({ preference, resolved, onChange }: ThemeMenuProps) {
  const { m } = useI18n();
  const labels: Record<ThemePreference, string> = {
    system: m.themeMenu.system,
    light: m.themeMenu.light,
    dark: m.themeMenu.dark,
  };

  const triggerIcon =
    preference === "system" ? (
      <MonitorIcon size={16} />
    ) : resolved === "dark" ? (
      <MoonIcon size={16} />
    ) : (
      <SunIcon size={16} />
    );

  return (
    <DropdownMenu>
      <Tooltip
        content={m.themeMenu.tooltip(labels[preference])}
        render={
          <DropdownMenu.Trigger
            render={
              <Button
                variant="ghost"
                size="sm"
                shape="square"
                icon={triggerIcon}
                aria-label={m.themeMenu.ariaLabel}
              />
            }
          />
        }
      />
      <DropdownMenu.Content align="end">
        <DropdownMenu.Group>
          <DropdownMenu.Label>{m.themeMenu.label}</DropdownMenu.Label>
          <DropdownMenu.RadioGroup
            value={preference}
            onValueChange={(value) => {
              if (value === "system" || value === "light" || value === "dark") {
                onChange(value);
              }
            }}
          >
            <DropdownMenu.RadioItem value="system" icon={<MonitorIcon size={15} />}>
              {labels.system}
              <DropdownMenu.RadioItemIndicator />
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="light" icon={<SunIcon size={15} />}>
              {labels.light}
              <DropdownMenu.RadioItemIndicator />
            </DropdownMenu.RadioItem>
            <DropdownMenu.RadioItem value="dark" icon={<MoonIcon size={15} />}>
              {labels.dark}
              <DropdownMenu.RadioItemIndicator />
            </DropdownMenu.RadioItem>
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Group>
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}
