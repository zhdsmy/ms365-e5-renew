import { describe, expect, it } from "vitest";
import {
  canRunAccount,
  getAccountStateBadge,
  getAuthLabel,
  getMethodBadgeVariant,
  getOutcomeBadge,
} from "./state";

describe("state-to-badge mappings", () => {
  it("maps account states to localized labels and Kumo badge specs", () => {
    expect(getAccountStateBadge("idle", "en")).toEqual({
      label: "Idle",
      variant: "success",
      appearance: "dot",
    });
    expect(getAccountStateBadge("running", "en")).toEqual({
      label: "Running",
      variant: "info",
      appearance: "filled",
    });
    expect(getAccountStateBadge("paused", "en")).toEqual({
      label: "Paused",
      variant: "warning",
      appearance: "dot",
    });
    expect(getAccountStateBadge("idle", "zh-CN").label).toBe("空闲");
    expect(getAccountStateBadge("paused", "ja").label).toBe("一時停止");
  });

  it("maps request outcomes to semantic Kumo badge variants", () => {
    expect(getOutcomeBadge("ok", "en")).toEqual({ label: "Succeeded", variant: "success" });
    expect(getOutcomeBadge("rejected", "en")).toEqual({
      label: "Rejected",
      variant: "error",
    });
    expect(getOutcomeBadge("transient", "en")).toEqual({
      label: "Transient",
      variant: "warning",
    });
    expect(getOutcomeBadge("ok", "zh-CN").label).toBe("成功");
  });

  it("maps auth type, HTTP method and runnable state", () => {
    expect(getAuthLabel("password", "en")).toBe("Password");
    expect(getAuthLabel("client_secret", "en")).toBe("Client secret");
    expect(getAuthLabel("password", "zh-CN")).toBe("密码认证");
    expect(getAuthLabel("client_secret", "zh-TW")).toBe("用戶端密碼");
    expect(getMethodBadgeVariant("GET")).toBe("neutral");
    expect(getMethodBadgeVariant("PUT")).toBe("info");
    expect(canRunAccount("idle")).toBe(true);
    expect(canRunAccount("running")).toBe(false);
    expect(canRunAccount("paused")).toBe(false);
  });
});
