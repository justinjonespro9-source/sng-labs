import type { BufferPost } from "./adapter";

export const UNKNOWN_SEARCH_PAGE_SIZE = 25;
/** Hard stop so a runaway cursor cannot loop forever. Hitting it is incomplete, never proof of absence. */
export const UNKNOWN_SEARCH_MAX_PAGES = 40;

export type UnknownPostSearch =
  | { kind: "match"; post: BufferPost; pages: number; scanned: number }
  | { kind: "ambiguous"; matches: number; pages: number; scanned: number }
  | { kind: "absent"; pages: number; scanned: number }
  | { kind: "incomplete"; reason: string; pages: number; scanned: number };

export type ListPostsPage = (input: { first: number; after?: string }) => Promise<{
  posts: BufferPost[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}>;

/**
 * Walk every page of a channel's Buffer posts looking for the timed-out submission.
 * Absence is reported only after the listing ends. A truncated page, a missing cursor,
 * a failed request, or more than one match stays unresolved.
 */
export async function searchUnknownBufferPost(
  listPage: ListPostsPage,
  input: { channelId: string; text: string; sinceMs: number },
): Promise<UnknownPostSearch> {
  const matches: BufferPost[] = [];
  let after: string | undefined;
  let pages = 0;
  let scanned = 0;

  while (pages < UNKNOWN_SEARCH_MAX_PAGES) {
    let page: Awaited<ReturnType<ListPostsPage>>;
    try {
      page = await listPage({ first: UNKNOWN_SEARCH_PAGE_SIZE, after });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Buffer post listing failed";
      return { kind: "incomplete", reason, pages, scanned };
    }
    pages += 1;
    scanned += page.posts.length;
    for (const post of page.posts) {
      if (post.channelId !== input.channelId) continue;
      if (post.text.trim() !== input.text) continue;
      if (new Date(post.createdAt).getTime() < input.sinceMs) continue;
      matches.push(post);
    }
    if (!page.pageInfo.hasNextPage) {
      if (matches.length === 1) return { kind: "match", post: matches[0], pages, scanned };
      if (matches.length > 1) return { kind: "ambiguous", matches: matches.length, pages, scanned };
      return { kind: "absent", pages, scanned };
    }
    if (!page.pageInfo.endCursor) {
      return { kind: "incomplete", reason: "Buffer reported another page without a cursor", pages, scanned };
    }
    after = page.pageInfo.endCursor;
  }

  return { kind: "incomplete", reason: `Buffer listing exceeded ${UNKNOWN_SEARCH_MAX_PAGES} pages`, pages, scanned };
}
