import { describe, expect, it } from "vitest";
import { accountHref, parseHashRoute } from "./router";

describe("hash router", () => {
  it("parses overview, account and add routes", () => {
    expect(parseHashRoute("")).toEqual({ page: "overview" });
    expect(parseHashRoute("#/")).toEqual({ page: "overview" });
    expect(parseHashRoute("#/add")).toEqual({ page: "add" });
    expect(parseHashRoute("#/add/")).toEqual({ page: "add" });
    expect(parseHashRoute("#/settings")).toEqual({ page: "overview" });
    expect(parseHashRoute("#/accounts/main")).toEqual({
      page: "account",
      name: "main",
    });
    expect(parseHashRoute("#/accounts/backup%2001")).toEqual({
      page: "account",
      name: "backup 01",
    });
    expect(parseHashRoute("#/unknown/path")).toEqual({ page: "overview" });
  });

  it("builds encoded account hrefs", () => {
    expect(accountHref("main")).toBe("#/accounts/main");
    expect(accountHref("team/a")).toBe("#/accounts/team%2Fa");
  });
});
