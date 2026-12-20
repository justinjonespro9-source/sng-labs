import { redactSecretText } from "../../social-accounts/redaction";
import { requireBufferApiKey } from "./config";

/** Official Buffer GraphQL API (https://developers.buffer.com). Server-side only; the key never leaves this module. */
export const BUFFER_GRAPHQL_ENDPOINT = "https://api.buffer.com";
export const BUFFER_UPLOADS_ENDPOINT = "https://uploads.buffer.com";
export const BUFFER_ADAPTER_VERSION = "buffer-graphql-v1";

const DEFAULT_TIMEOUT_MS = 20_000;
/** Never sleep inside a request: a 15m/24h/30d Retry-After is surfaced to the operator instead. */
const MAX_INLINE_RETRY_SECONDS = 5;

export type BufferFetch = (input: string, init: RequestInit) => Promise<Response>;

export type BufferRateLimit = Record<string, { remaining: number; resetSeconds: number }>;

export type BufferErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "UNEXPECTED"
  | "RATE_LIMIT_EXCEEDED"
  | "INVALID_INPUT"
  | "LIMIT_REACHED"
  | "MUTATION_ERROR"
  | "TIMEOUT"
  | "NETWORK"
  | "UPLOAD_FAILED"
  | "ASSET_NOT_READY"
  | "MEDIA_REJECTED";

export class BufferApiError extends Error {
  constructor(
    message: string,
    readonly code: BufferErrorCode,
    readonly details: { retryAfterSeconds?: number; window?: string; status?: number; typename?: string } = {},
  ) {
    super(redactSecretText(message));
    this.name = "BufferApiError";
  }

  /** True when the request may have reached Buffer, so a blind retry could duplicate a post. */
  get outcomeUnknown() {
    return this.code === "TIMEOUT" || this.code === "NETWORK" || this.code === "UNEXPECTED";
  }
}

export function parseRateLimitHeader(raw: string | null): BufferRateLimit {
  if (!raw) return {};
  const result: BufferRateLimit = {};
  for (const policy of raw.split(/,\s*(?=")/)) {
    const name = policy.match(/"([^"]+)"/)?.[1];
    const remaining = policy.match(/r=(\d+)/)?.[1];
    const reset = policy.match(/t=(\d+)/)?.[1];
    if (name && remaining !== undefined) result[name] = { remaining: Number(remaining), resetSeconds: Number(reset ?? 0) };
  }
  return result;
}

export type BufferClientOptions = { apiKey?: string; fetch?: BufferFetch; timeoutMs?: number };

export type BufferGraphQLResult<T> = { data: T; rateLimit: BufferRateLimit };

export class BufferClient {
  private readonly apiKey: string;
  private readonly fetchImpl: BufferFetch;
  private readonly timeoutMs: number;
  lastRateLimit: BufferRateLimit = {};

  constructor(options: BufferClientOptions = {}) {
    this.apiKey = options.apiKey ?? requireBufferApiKey();
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(url, {
        ...init,
        headers: { Authorization: `Bearer ${this.apiKey}`, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      if (name === "TimeoutError" || name === "AbortError") throw new BufferApiError("Buffer did not respond before the timeout", "TIMEOUT");
      throw new BufferApiError("Could not reach Buffer", "NETWORK");
    }
  }

  async graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<BufferGraphQLResult<T>> {
    for (let attempt = 1; ; attempt += 1) {
      const response = await this.send(BUFFER_GRAPHQL_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
      });
      this.lastRateLimit = parseRateLimitHeader(response.headers.get("ratelimit"));
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("retry-after") ?? "0");
        const body = (await response.json().catch(() => null)) as { errors?: Array<{ extensions?: { window?: string } }> } | null;
        const window = body?.errors?.[0]?.extensions?.window;
        if (attempt < 2 && retryAfter > 0 && retryAfter <= MAX_INLINE_RETRY_SECONDS) {
          await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000 + Math.random() * 500));
          continue;
        }
        throw new BufferApiError(`Buffer rate limit reached${window ? ` (${window} window)` : ""}; retry in ${retryAfter}s`, "RATE_LIMIT_EXCEEDED", { retryAfterSeconds: retryAfter, window, status: 429 });
      }
      if (response.status >= 500) throw new BufferApiError(`Buffer returned HTTP ${response.status}`, "UNEXPECTED", { status: response.status });
      const payload = (await response.json().catch(() => null)) as { data?: T; errors?: Array<{ message?: string; extensions?: { code?: string; retryAfterSeconds?: number } }> } | null;
      if (!payload) throw new BufferApiError("Buffer returned an unreadable response", "UNEXPECTED", { status: response.status });
      const firstError = payload.errors?.[0];
      if (firstError && !payload.data) {
        const code = (firstError.extensions?.code ?? "UNEXPECTED") as BufferErrorCode;
        const known: BufferErrorCode[] = ["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND", "UNEXPECTED", "RATE_LIMIT_EXCEEDED"];
        throw new BufferApiError(firstError.message ?? "Buffer request failed", known.includes(code) ? code : "UNEXPECTED", { retryAfterSeconds: firstError.extensions?.retryAfterSeconds });
      }
      if (firstError) {
        const code = firstError.extensions?.code;
        if (code === "UNAUTHORIZED" || code === "FORBIDDEN") throw new BufferApiError(firstError.message ?? "Buffer request not permitted", code);
      }
      return { data: payload.data as T, rateLimit: this.lastRateLimit };
    }
  }

  /** Upload from a public https URL. Buffer downloads and stores the file; posts attach it by asset id. */
  async uploadFromUrl(input: { url: string; fileName: string; organizationId: string }): Promise<BufferUploadedAsset> {
    const response = await this.send(`${BUFFER_UPLOADS_ENDPOINT}/uploads/url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "wait=30" },
      body: JSON.stringify({ url: input.url, metadata: { name: input.fileName, organizationId: input.organizationId } }),
    });
    if (response.status === 200 || response.status === 201 || response.status === 202) {
      return (await response.json()) as BufferUploadedAsset;
    }
    const text = (await response.text().catch(() => "")).slice(0, 500);
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get("retry-after") ?? "0");
      throw new BufferApiError(`Buffer upload limit reached; retry in ${retryAfter}s`, "RATE_LIMIT_EXCEEDED", { retryAfterSeconds: retryAfter, status: 429 });
    }
    if (response.status === 401) throw new BufferApiError("Buffer rejected the API key for uploads", "UNAUTHORIZED", { status: 401 });
    if (response.status === 403) throw new BufferApiError("The Buffer API key lacks the assets:write scope or cannot upload to this organization", "FORBIDDEN", { status: 403 });
    if (response.status >= 500) throw new BufferApiError(`Buffer upload failed with HTTP ${response.status}`, "UNEXPECTED", { status: response.status });
    throw new BufferApiError(`Buffer upload rejected (HTTP ${response.status})${text ? `: ${text}` : ""}`, "UPLOAD_FAILED", { status: response.status });
  }
}

export type BufferUploadedAsset = {
  id: string;
  status: "ready" | "processing" | "failed";
  type?: "image" | "video" | "document";
  mimeType?: string;
  size?: number;
  source?: string;
  thumbnail?: string;
  image?: { width: number; height: number };
  video?: { width: number; height: number; durationMs: number };
};
