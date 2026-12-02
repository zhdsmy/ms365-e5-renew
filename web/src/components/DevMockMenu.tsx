import { useCallback, useEffect, useState } from "react";
import { FlaskIcon } from "@phosphor-icons/react/dist/csr/Flask";
import { Button } from "@cloudflare/kumo/components/button";
import { Popover } from "@cloudflare/kumo/components/popover";
import { Switch } from "@cloudflare/kumo/components/switch";
import { Tooltip } from "@cloudflare/kumo/components/tooltip";
import type { MockConfig } from "../../mock/server";

interface DevMockState extends MockConfig {
  validToken?: string;
}

interface DevMockMenuProps {
  onMutated: () => void;
}

export function DevMockMenu({ onMutated }: DevMockMenuProps) {
  const [open, setOpen] = useState(false);
  const [config, setConfig] = useState<DevMockState | null>(null);
  const [busy, setBusy] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const res = await fetch("__mock/config", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as DevMockState;
      setConfig(data);
    } catch {
      // Dev mock endpoint absent (e.g. talking to real Go backend).
      setConfig(null);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  if (!config) return null;

  async function updateFlag(key: keyof MockConfig, value: boolean) {
    setBusy(true);
    try {
      const res = await fetch("__mock/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: value }),
      });
      if (res.ok) {
        setConfig((await res.json()) as DevMockState);
        onMutated();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    try {
      const res = await fetch("__mock/reset", { method: "POST" });
      if (res.ok) {
        const data = (await res.json()) as { config: DevMockState };
        setConfig(data.config);
        onMutated();
      }
    } finally {
      setBusy(false);
    }
  }

  const activeCount = [
    config.unauthorized,
    config.empty,
    config.error,
    config.slow,
  ].filter(Boolean).length;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tooltip
        content="Dev mock controls"
        render={
          <Popover.Trigger
            render={
              activeCount > 0 ? (
                <Button
                  variant="outline"
                  size="sm"
                  icon={<FlaskIcon size={16} />}
                >
                  Mock ({activeCount})
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  shape="square"
                  icon={<FlaskIcon size={16} />}
                  aria-label="Dev mock controls"
                />
              )
            }
          />
        }
      />
      <Popover.Content side="bottom" align="end" className="w-72 p-4">
        <div className="grid gap-3">
          <div className="flex items-center justify-between gap-2">
            <Popover.Title className="text-sm font-semibold text-kumo-strong">
              Dev mock controls
            </Popover.Title>
            <Button
              size="xs"
              variant="secondary"
              disabled={busy}
              onClick={() => void handleReset()}
            >
              Reset data
            </Button>
          </div>
          <Popover.Description className="text-xs text-kumo-subtle">
            In-memory API backed by <code className="font-mono">docs/fixtures</code>. Dev token:{" "}
            <code className="font-mono">{config.validToken ?? "dev-token"}</code>.
          </Popover.Description>

          <div className="grid gap-2.5 pt-1">
            <Switch
              size="sm"
              label="Require auth (401)"
              checked={config.unauthorized}
              disabled={busy}
              onCheckedChange={(checked) => void updateFlag("unauthorized", checked)}
            />
            <Switch
              size="sm"
              label="Empty account list"
              checked={config.empty}
              disabled={busy}
              onCheckedChange={(checked) => void updateFlag("empty", checked)}
            />
            <Switch
              size="sm"
              label="Simulate API error (500)"
              checked={config.error}
              disabled={busy}
              onCheckedChange={(checked) => void updateFlag("error", checked)}
            />
            <Switch
              size="sm"
              label="Slow responses (+1.2s)"
              checked={config.slow}
              disabled={busy}
              onCheckedChange={(checked) => void updateFlag("slow", checked)}
            />
          </div>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
