import { describe, expect, it } from "vitest";
import type { BufferPost } from "./adapter";
import { searchUnknownBufferPost, UNKNOWN_SEARCH_PAGE_SIZE } from "./reconcile-search";

function post(id: string, text: string, createdAt: string): BufferPost {
  return {
    id, channelId: "ch_x", channelService: "twitter", text, status: "scheduled", dueAt: null, sentAt: null,
    externalLink: null, schedulingType: "automatic", shareMode: "customScheduled", notificationStatus: null,
    error: null, createdAt, updatedAt: createdAt,
  };
}

describe("searchUnknownBufferPost", () => {
  const since = Date.parse("2026-12-20T12:00:00Z");
  const text = "What's your exact number? Demo $ simulation.";

  it("finds a match that is not on the first page", async () => {
    const pages = [
      Array.from({ length: UNKNOWN_SEARCH_PAGE_SIZE }, (_, i) => post(`old_${i}`, "unrelated", "2026-12-20T11:00:00Z")),
      [post("hit", text, "2026-12-20T12:01:00Z")],
    ];
    const result = await searchUnknownBufferPost(async ({ after }) => {
      const index = after ? Number(after) : 0;
      const posts = pages[index] ?? [];
      return { posts, pageInfo: { hasNextPage: index + 1 < pages.length, endCursor: index + 1 < pages.length ? String(index + 1) : null } };
    }, { channelId: "ch_x", text, sinceMs: since });
    expect(result).toMatchObject({ kind: "match", pages: 2 });
    if (result.kind === "match") expect(result.post.id).toBe("hit");
  });

  it("does not treat a truncated first page as proof the post is absent", async () => {
    const result = await searchUnknownBufferPost(async () => ({
      posts: Array.from({ length: UNKNOWN_SEARCH_PAGE_SIZE }, (_, i) => post(`p_${i}`, "other", "2026-12-20T12:01:00Z")),
      pageInfo: { hasNextPage: true, endCursor: null },
    }), { channelId: "ch_x", text, sinceMs: since });
    expect(result.kind).toBe("incomplete");
  });

  it("reports absence only after the listing ends", async () => {
    const result = await searchUnknownBufferPost(async () => ({
      posts: [post("p1", "other", "2026-12-20T12:01:00Z")],
      pageInfo: { hasNextPage: false, endCursor: null },
    }), { channelId: "ch_x", text, sinceMs: since });
    expect(result).toMatchObject({ kind: "absent", scanned: 1 });
  });

  it("keeps multiple matches unresolved", async () => {
    const result = await searchUnknownBufferPost(async () => ({
      posts: [post("a", text, "2026-12-20T12:01:00Z"), post("b", text, "2026-12-20T12:02:00Z")],
      pageInfo: { hasNextPage: false, endCursor: null },
    }), { channelId: "ch_x", text, sinceMs: since });
    expect(result).toMatchObject({ kind: "ambiguous", matches: 2 });
  });
});
