import { sealSecret } from "../lib/seal";
import type {
  AccountDetailResponse,
  AccountInput,
  AccountSummary,
  AccountUpdate,
  ApiErrorBody,
  ApiErrorCode,
  EndpointsResponse,
  ErrorParams,
  GlobalNotifyUpdate,
  HealthResponse,
  NotifyMode,
  NotifySettingsResponse,
  NotifyTestRequest,
  NotifyTestResponse,
  NotifyUpdate,
  OverviewResponse,
  PauseRequestBody,
  RetentionResponse,
  RetentionUpdate,
  SealedSecret,
  SubscriptionsResponse,
  TransitKey,
} from "./types";

const TOKEN_STORAGE_KEY = "ms365_e5_renew_admin_token";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode | "network" | "http_error" | (string & {});
  readonly params?: ErrorParams;

  constructor(
    status: number,
    code: ApiErrorCode | "network" | "http_error" | (string & {}),
    message: string,
    params?: ErrorParams,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.params = params;
  }
}

// The token is kept in localStorage until logout or the next 401. Versions up
// to 0.1.1 used sessionStorage; a token found there is moved over once.
export function getStoredToken(): string | null {
  try {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) return token;
    const legacy = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (legacy) {
      localStorage.setItem(TOKEN_STORAGE_KEY, legacy);
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    return legacy;
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function clearStoredToken(): void {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  skipAuth?: boolean;
  tokenOverride?: string;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json; charset=utf-8";
  }

  if (!options.skipAuth) {
    const token = options.tokenOverride ?? getStoredToken();
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(0, "network", "Cannot reach the server");
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text.length > 0) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errBody = payload as Partial<ApiErrorBody> | null;
    const code =
      errBody?.error ?? (response.status === 401 ? "unauthorized" : "http_error");
    const params = errBody?.params;
    const message =
      errBody?.message ||
      (response.status === 401
        ? "Admin token required"
        : `Request failed (HTTP ${response.status})`);
    throw new ApiError(response.status, code, message, params);
  }

  return payload as T;
}

/**
 * Seals secret for the account name and calls send with it. When the
 * service has restarted since the key was read, reads the new key and
 * tries once more.
 */
async function sendSealed<T>(
  name: string,
  secret: string,
  send: (sealed: SealedSecret) => Promise<T>,
): Promise<T> {
  try {
    return await send(await sealSecret(await api.getTransitKey(), name, secret));
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== "transit_key_changed") throw err;
    return send(await sealSecret(await api.getTransitKey(), name, secret));
  }
}

export const api = {
  getHealth(signal?: AbortSignal): Promise<HealthResponse> {
    return request<HealthResponse>("api/health", { skipAuth: true, signal });
  },

  getOverview(
    options?: { signal?: AbortSignal; tokenOverride?: string },
  ): Promise<OverviewResponse> {
    return request<OverviewResponse>("api/overview", {
      signal: options?.signal,
      tokenOverride: options?.tokenOverride,
    });
  },

  getAccountDetail(
    name: string,
    signal?: AbortSignal,
  ): Promise<AccountDetailResponse> {
    return request<AccountDetailResponse>(
      `api/accounts/${encodeURIComponent(name)}`,
      { signal },
    );
  },

  getSubscriptions(
    name: string,
    signal?: AbortSignal,
  ): Promise<SubscriptionsResponse> {
    return request<SubscriptionsResponse>(
      `api/accounts/${encodeURIComponent(name)}/subscriptions`,
      { signal },
    );
  },

  setSubscriptions(
    name: string,
    enabled: boolean,
  ): Promise<SubscriptionsResponse> {
    return request<SubscriptionsResponse>(
      `api/accounts/${encodeURIComponent(name)}/subscriptions`,
      { method: "PUT", body: { enabled } },
    );
  },

  pauseAccount(name: string, reason?: string): Promise<AccountSummary> {
    const trimmed = reason?.trim();
    const body: PauseRequestBody = trimmed ? { reason: trimmed } : {};
    return request<AccountSummary>(
      `api/accounts/${encodeURIComponent(name)}/pause`,
      { method: "POST", body },
    );
  },

  resumeAccount(name: string): Promise<AccountSummary> {
    return request<AccountSummary>(
      `api/accounts/${encodeURIComponent(name)}/resume`,
      { method: "POST" },
    );
  },

  runAccount(name: string): Promise<AccountSummary> {
    return request<AccountSummary>(
      `api/accounts/${encodeURIComponent(name)}/run`,
      { method: "POST" },
    );
  },

  getTransitKey(): Promise<TransitKey> {
    return request<TransitKey>("api/transit-key");
  },

  /** Adds an account. secret is the password or client secret as typed. */
  addAccount(
    input: Omit<AccountInput, "secret">,
    secret: string,
  ): Promise<AccountSummary> {
    return sendSealed(input.name, secret, (sealed) =>
      request<AccountSummary>("api/accounts", {
        method: "POST",
        body: { ...input, secret: sealed } satisfies AccountInput,
      }),
    );
  },

  /** Changes an account. An omitted field or secret keeps the stored value. */
  updateAccount(
    name: string,
    update: Omit<AccountUpdate, "secret">,
    secret?: string,
  ): Promise<AccountSummary> {
    const send = (sealed?: SealedSecret) =>
      request<AccountSummary>(`api/accounts/${encodeURIComponent(name)}`, {
        method: "PUT",
        body: { ...update, secret: sealed } satisfies AccountUpdate,
      });
    return secret === undefined ? send() : sendSealed(name, secret, send);
  },

  async deleteAccount(name: string): Promise<void> {
    await request<null>(`api/accounts/${encodeURIComponent(name)}`, {
      method: "DELETE",
    });
  },

  getEndpoints(signal?: AbortSignal): Promise<EndpointsResponse> {
    return request<EndpointsResponse>("api/endpoints", { signal });
  },

  getNotify(signal?: AbortSignal): Promise<NotifySettingsResponse> {
    return request<NotifySettingsResponse>("api/notify", { signal });
  },

  updateGlobalNotify(update: GlobalNotifyUpdate): Promise<NotifySettingsResponse> {
    return request<NotifySettingsResponse>("api/notify", {
      method: "PUT",
      body: update,
    });
  },

  updateAccountNotify(
    name: string,
    mode: NotifyMode,
    update: NotifyUpdate,
  ): Promise<NotifySettingsResponse> {
    return request<NotifySettingsResponse>(
      `api/accounts/${encodeURIComponent(name)}/notify`,
      { method: "PUT", body: { ...update, mode } },
    );
  },

  testNotify(body: NotifyTestRequest = {}): Promise<NotifyTestResponse> {
    return request<NotifyTestResponse>("api/notify/test", {
      method: "POST",
      body,
    });
  },

  getRetention(signal?: AbortSignal): Promise<RetentionResponse> {
    return request<RetentionResponse>("api/retention", { signal });
  },

  updateRetention(update: RetentionUpdate): Promise<RetentionResponse> {
    return request<RetentionResponse>("api/retention", {
      method: "PUT",
      body: update,
    });
  },
};
