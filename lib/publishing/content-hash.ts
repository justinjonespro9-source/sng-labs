import { createHash } from "node:crypto";

export type HashableMedia = { mediaAssetId: string; position: number; sha256: string | null; sourceUrl: string; altText: string | null };

export type HashableContent = {
  body: string;
  socialAccountId: string | null;
  media: HashableMedia[];
};

/** Exact text sent to the provider. The reviewed caption is the post; CTA/visual brief fields are planning notes. */
export function composePostText(draft: { body: string }) {
  return draft.body.replace(/\r\n/g, "\n").trim();
}

/** Stable hash of everything a reviewer approves: post text, destination account and the ordered media set. */
export function computeContentHash(content: HashableContent) {
  const media = [...content.media]
    .sort((a, b) => a.position - b.position || a.mediaAssetId.localeCompare(b.mediaAssetId))
    .map((item) => {
      if (!item.sha256) throw new Error("Media asset is missing its approved fingerprint");
      return [item.mediaAssetId, item.sha256, (item.altText ?? "").trim()];
    });
  const canonical = JSON.stringify({ v: 1, text: composePostText(content), account: content.socialAccountId ?? null, media });
  return createHash("sha256").update(canonical).digest("hex");
}

export function draftHashInput(draft: { body: string; socialAccountId: string | null; media: Array<{ mediaAssetId: string; position: number; mediaAsset: { sha256: string | null; sourceUrl: string; altText: string | null } }> }): HashableContent {
  return {
    body: draft.body,
    socialAccountId: draft.socialAccountId,
    media: draft.media.map((item) => ({ mediaAssetId: item.mediaAssetId, position: item.position, sha256: item.mediaAsset.sha256, sourceUrl: item.mediaAsset.sourceUrl, altText: item.mediaAsset.altText })),
  };
}
