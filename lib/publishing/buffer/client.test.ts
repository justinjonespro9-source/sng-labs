import { describe, expect, it, vi } from "vitest";
import { BufferAdapter, supportedSchedulingTypes, type BufferChannel } from "./adapter";
import { BufferApiError, BufferClient, parseRateLimitHeader } from "./client";
import { BufferDisabledError, getBufferAvailability, requireBufferApiKey } from "./config";

const KEY = "buf_test_key_0123456789";

function json(body: unknown, init: ResponseInit = {}) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json", ...(init.headers ?? {}) }, ...init });
}

function clientWith(responses: Array<Response | Error>) {
  const fetch = vi.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error("unexpected request");
    if (next instanceof Error) throw next;
    return next;
  });
  return { fetch, client: new BufferClient({ apiKey: KEY, fetch }) };
}

const channel: BufferChannel = {
  id: "ch_x", organizationId: "org_1", name: "exactstat", displayName: "ExactStat", service: "twitter", type: "profile", descriptor: "Profile",
  externalLink: "https://x.com/exactstat", timezone: "America/Chicago", isDisconnected: false, isLocked: false, isQueuePaused: false, hasActiveMemberDevice: false, metadata: null,
};

describe("Buffer configuration", () => {
  it("is disabled by default and needs explicit true flags", () => {
    expect(getBufferAvailability({})).toMatchObject({ hasKey: false, canConnect: false, canPublish: false });
    expect(getBufferAvailability({ BUFFER_API_KEY: KEY })).toMatchObject({ hasKey: true, canConnect: false, canPublish: false });
    expect(getBufferAvailability({ BUFFER_API_KEY: KEY, BUFFER_INTEGRATION_ENABLED: "1" }).canConnect).toBe(false);
    expect(getBufferAvailability({ BUFFER_API_KEY: KEY, BUFFER_INTEGRATION_ENABLED: "true" })).toMatchObject({ canConnect: true, canPublish: false });
    expect(getBufferAvailability({ BUFFER_API_KEY: KEY, BUFFER_PUBLISHING_ENABLED: "true" }).canPublish).toBe(false);
    expect(getBufferAvailability({ BUFFER_API_KEY: KEY, BUFFER_INTEGRATION_ENABLED: "TRUE", BUFFER_PUBLISHING_ENABLED: "true" }).canPublish).toBe(true);
  });

  it("refuses to hand out the key when the integration is off and never echoes it", () => {
    expect(() => requireBufferApiKey({ BUFFER_API_KEY: KEY })).toThrow(BufferDisabledError);
    try {
      requireBufferApiKey({ BUFFER_API_KEY: KEY });
    } catch (error) {
      expect(String((error as Error).message)).not.toContain(KEY);
    }
    expect(requireBufferApiKey({ BUFFER_API_KEY: KEY, BUFFER_INTEGRATION_ENABLED: "true" })).toBe(KEY);
  });
});

describe("BufferClient", () => {
  it("sends a bearer GraphQL request and returns data with rate-limit headers", async () => {
    const { client, fetch } = clientWith([json({ data: { account: { id: "a1", organizations: [] } } }, { headers: { RateLimit: '"15m"; r=98; t=897' } })]);
    const result = await client.graphql<{ account: { id: string } }>("query { account { id } }");
    expect(result.data.account.id).toBe("a1");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.buffer.com");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(client.lastRateLimit["15m"]).toEqual({ remaining: 98, resetSeconds: 897 });
  });

  it("maps GraphQL error codes and redacts secrets from messages", async () => {
    const { client } = clientWith([json({ errors: [{ message: `bad token Bearer ${KEY}`, extensions: { code: "UNAUTHORIZED" } }] })]);
    const error = await client.graphql("query { account { id } }").catch((caught) => caught);
    expect(error).toBeInstanceOf(BufferApiError);
    expect(error.code).toBe("UNAUTHORIZED");
    expect(error.message).not.toContain(KEY);
    expect(error.outcomeUnknown).toBe(false);
  });

  it("surfaces plan rate limits with Retry-After instead of retrying for long", async () => {
    const { client, fetch } = clientWith([new Response("{}", { status: 429, headers: { "Retry-After": "120" } })]);
    const error = await client.graphql("query { account { id } }").catch((caught) => caught);
    expect(error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(error.details.retryAfterSeconds).toBe(120);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("treats timeouts and network failures as outcome-unknown", async () => {
    const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
    const { client } = clientWith([timeout]);
    const error = await client.graphql("mutation { x }").catch((caught) => caught);
    expect(error.code).toBe("TIMEOUT");
    expect(error.outcomeUnknown).toBe(true);
  });

  it("explains missing assets scope on upload", async () => {
    const { client } = clientWith([new Response("forbidden", { status: 403 })]);
    const error = await client.uploadFromUrl({ url: "https://cdn.example.com/a.png", fileName: "a.png", organizationId: "org_1" }).catch((caught) => caught);
    expect(error.code).toBe("FORBIDDEN");
    expect(error.message).toMatch(/assets:write/);
  });

  it("parses multi-window RateLimit headers", () => {
    expect(parseRateLimitHeader('"15m"; r=10; t=60, "24h"; r=500; t=3600')).toEqual({ "15m": { remaining: 10, resetSeconds: 60 }, "24h": { remaining: 500, resetSeconds: 3600 } });
  });
});

describe("BufferAdapter", () => {
  it("creates a post and returns the Buffer post", async () => {
    const post = { id: "p1", channelId: "ch_x", channelService: "twitter", text: "Hello", status: "scheduled", dueAt: "2026-12-20T18:00:00.000Z", sentAt: null, externalLink: null, schedulingType: "automatic", shareMode: "customScheduled", notificationStatus: null, error: null, createdAt: "2026-12-19T00:00:00.000Z", updatedAt: "2026-12-19T00:00:00.000Z", assets: [] };
    const { client, fetch } = clientWith([json({ data: { createPost: { __typename: "PostActionSuccess", post } } })]);
    const created = await new BufferAdapter(client).createPost({ channelId: "ch_x", text: "Hello", schedulingType: "automatic", mode: "customScheduled", dueAt: post.dueAt });
    expect(created.id).toBe("p1");
    const body = JSON.parse(String((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body.variables.input).toMatchObject({ channelId: "ch_x", text: "Hello", mode: "customScheduled", schedulingType: "automatic", assets: [] });
  });

  it("raises typed mutation errors without claiming the outcome is unknown", async () => {
    const { client } = clientWith([json({ data: { createPost: { __typename: "InvalidInputError", message: "Text too long" } } })]);
    const error = await new BufferAdapter(client).createPost({ channelId: "ch_x", text: "x", schedulingType: "automatic", mode: "addToQueue" }).catch((caught) => caught);
    expect(error.code).toBe("INVALID_INPUT");
    expect(error.outcomeUnknown).toBe(false);
  });

  it("knows which channels can publish automatically", () => {
    expect(supportedSchedulingTypes(channel)).toEqual(["automatic"]);
    expect(supportedSchedulingTypes({ service: "instagram", type: "profile" })).toEqual(["notification"]);
    expect(supportedSchedulingTypes({ service: "instagram", type: "business" })).toEqual(["automatic", "notification"]);
    expect(supportedSchedulingTypes({ service: "tiktok", type: "business" })).toEqual(["automatic", "notification"]);
  });
});
