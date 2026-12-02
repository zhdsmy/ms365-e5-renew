import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  validateAccountDetailResponse,
  validateApiErrorBody,
  validateEndpointsResponse,
  validateHealthResponse,
  validateNotifySettingsResponse,
  validateNotifyTestResponse,
  validateOverviewResponse,
  validateRetentionResponse,
  validateSubscriptionsResponse,
  validateTransitKey,
} from "./schema";
import type {
  AccountDetailResponse,
  ApiErrorBody,
  EndpointsResponse,
  HealthResponse,
  NotifySettingsResponse,
  NotifyTestResponse,
  OverviewResponse,
  RetentionResponse,
  SubscriptionsResponse,
  TransitKey,
} from "./types";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "../../../docs/fixtures");

function readFixture(name: string): unknown {
  return JSON.parse(readFileSync(path.join(FIXTURES_DIR, name), "utf8")) as unknown;
}

describe("docs/fixtures API contract validation", () => {
  const fixtureValidators: Record<string, (data: unknown) => unknown> = {
    "health.json": (d): HealthResponse => validateHealthResponse(d),
    "overview.json": (d): OverviewResponse => validateOverviewResponse(d),
    "account-main.json": (d): AccountDetailResponse =>
      validateAccountDetailResponse(d),
    "account-backup.json": (d): AccountDetailResponse =>
      validateAccountDetailResponse(d),
    "endpoints.json": (d): EndpointsResponse => validateEndpointsResponse(d),
    "error-unauthorized.json": (d): ApiErrorBody => validateApiErrorBody(d),
    "error-busy.json": (d): ApiErrorBody => validateApiErrorBody(d),
    "error-sign-in-failed.json": (d): ApiErrorBody => validateApiErrorBody(d),
    "transit-key.json": (d): TransitKey => validateTransitKey(d),
    "notify.json": (d): NotifySettingsResponse =>
      validateNotifySettingsResponse(d),
    "notify-test.json": (d): NotifyTestResponse =>
      validateNotifyTestResponse(d),
    "retention.json": (d): RetentionResponse => validateRetentionResponse(d),
    "subscriptions-main.json": (d): SubscriptionsResponse =>
      validateSubscriptionsResponse(d),
  };

  it("covers every JSON fixture file in docs/fixtures", () => {
    const files = readdirSync(FIXTURES_DIR)
      .filter((f) => f.endsWith(".json"))
      .sort();
    expect(files).toEqual(Object.keys(fixtureValidators).sort());
  });

  for (const [filename, validate] of Object.entries(fixtureValidators)) {
    it(`validates ${filename} strictly against TypeScript contract`, () => {
      const raw = readFixture(filename);
      const validated = validate(raw);
      expect(validated).toEqual(raw);
    });
  }

  it("rejects unknown fields to catch contract drift", () => {
    const mutated = { ...(readFixture("health.json") as object), extra: 1 };
    expect(() => validateHealthResponse(mutated)).toThrow(/unknown field/);
  });

  it("enforces paused state invariant on account summaries", () => {
    const backup = structuredClone(
      readFixture("account-backup.json"),
    ) as AccountDetailResponse;
    backup.account.pause = null;
    expect(() => validateAccountDetailResponse(backup)).toThrow(/non-null/);
  });
});
