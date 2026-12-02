import { describe, expect, it } from "vitest";
import { checkDraft, draftComplete, emptyDraft, type AccountDraft } from "./accountForm";

const FILLED: AccountDraft = {
  name: "renew-2",
  auth: "password",
  username: "renew@contoso.onmicrosoft.com",
  clientId: "11111111-2222-3333-4444-555555555555",
  tenant: "",
  secret: " p@ss wörd ",
};

describe("checkDraft", () => {
  it("accepts an empty draft and a valid one", () => {
    expect(checkDraft(emptyDraft(), [])).toEqual({});
    expect(checkDraft(FILLED, ["main"])).toEqual({});
    expect(draftComplete(emptyDraft(), {})).toBe(false);
    expect(draftComplete(FILLED, {})).toBe(true);
    expect(draftComplete({ ...FILLED, secret: "" }, {})).toBe(false);
  });

  it("rejects bad names and duplicates", () => {
    expect(checkDraft({ ...FILLED, name: "Main" }, []).name).toBeDefined();
    expect(checkDraft({ ...FILLED, name: "-x" }, []).name).toBeDefined();
    expect(checkDraft({ ...FILLED, name: "a".repeat(33) }, []).name).toBeDefined();
    expect(checkDraft(FILLED, ["renew-2"], "en").name).toContain("already exists");
    expect(checkDraft(FILLED, ["renew-2"], "zh-CN").name).toBe("已有同名账号，换一个名称");
  });

  it("rejects personal accounts and malformed usernames", () => {
    expect(
      checkDraft({ ...FILLED, username: "someone@hotmail.com" }, [], "en").username,
    ).toContain("personal Microsoft account");
    expect(
      checkDraft({ ...FILLED, username: "someone@outlook.jp" }, [], "zh-CN").username,
    ).toContain("个人 Microsoft 账号");
    expect(checkDraft({ ...FILLED, username: "renew" }, []).username).toBeDefined();
    expect(
      checkDraft({ ...FILLED, username: `${"a".repeat(250)}@b.example` }, []).username,
    ).toBeDefined();
  });

  it("rejects a client ID that is not a GUID and a malformed tenant", () => {
    const issues = checkDraft({ ...FILLED, clientId: "not-a-guid", tenant: "a b" }, []);
    expect(issues.clientId).toBeDefined();
    expect(issues.tenant).toBeDefined();
    expect(draftComplete(FILLED, issues)).toBe(false);
    expect(checkDraft({ ...FILLED, tenant: "-contoso" }, []).tenant).toBeDefined();
    expect(checkDraft({ ...FILLED, tenant: " contoso.onmicrosoft.com " }, [])).toEqual({});
  });

  it("rejects a blank or oversized secret", () => {
    expect(checkDraft({ ...FILLED, secret: "   " }, [], "en").secret).toBe(
      "Cannot contain only spaces",
    );
    expect(checkDraft({ ...FILLED, secret: "   " }, [], "zh-CN").secret).toBe("不能只有空格");
    expect(checkDraft({ ...FILLED, secret: "a".repeat(1024) }, []).secret).toBeUndefined();
    // 342 three-byte characters are 1026 bytes.
    expect(checkDraft({ ...FILLED, secret: "密".repeat(342) }, [], "en").secret).toBe(
      "Up to 1024 bytes",
    );
    expect(checkDraft({ ...FILLED, secret: "密".repeat(342) }, [], "zh-CN").secret).toBe(
      "最多 1024 字节",
    );
  });
});
