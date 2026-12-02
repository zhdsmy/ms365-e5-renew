import { describe, expect, it } from "vitest";
import {
  findSignInFix,
  getAadstsReason,
  getSignInFixes,
  signInFixLabel,
} from "./signInFixes";

describe("sign-in fixes", () => {
  it("finds the entry for a code anywhere in the text", () => {
    expect(findSignInFix("Sign-in failed (AADSTS50126)", "en")?.reason).toBe(
      "Incorrect username or password",
    );
    expect(findSignInFix("登录失败（AADSTS50126）", "zh-CN")?.reason).toBe(
      "用户名或密码错误",
    );
    expect(findSignInFix("AADSTS50079: MFA required", "zh-CN")?.reason).toBe(
      "需要多重身份验证",
    );
    expect(findSignInFix("AADSTS50059", "ja")?.reason).toContain("テナント");
  });

  it("skips unknown codes and text without codes", () => {
    expect(findSignInFix("AADSTS1 then AADSTS7000222", "en")?.reason).toBe(
      "Client secret expired",
    );
    expect(findSignInFix("AADSTS123456")).toBeNull();
    expect(findSignInFix("HTTP 403")).toBeNull();
    expect(findSignInFix("AADSTS501260")).toBeNull();
  });

  it("labels entries by their codes and maps individual AADSTS reasons", () => {
    const labels = getSignInFixes("en").map(signInFixLabel);
    expect(labels).toContain("AADSTS50076 / 50079");
    expect(labels).toContain("AADSTS50126");
    expect(labels).toContain("HTTP 403 (E5 subscriptions)");

    expect(getAadstsReason("AADSTS7000215", "en")).toBe("Incorrect client secret");
    expect(getAadstsReason("AADSTS7000215", "zh-TW")).toBe("用戶端密碼錯誤");
    expect(getAadstsReason("AADSTS999999", "en")).toBeNull();
  });
});
