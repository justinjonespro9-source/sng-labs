import { describe, expect, it } from "vitest";
import { composePostText, computeContentHash } from "./content-hash";
import { validateMediaForPlatform, validateMediaSet, validateText, weightedTextLength, type MediaFacts } from "./platform-rules";
import { evaluateSafeguards, type SafeguardProductReality } from "./safeguards";
import { channelMappingErrors, pilotForSlot } from "./buffer/pilot";
import type { BufferChannel } from "./buffer/adapter";

const image = (overrides: Partial<MediaFacts> = {}): MediaFacts => ({ kind: "IMAGE", mimeType: "image/jpeg", byteSize: 400_000, width: 1080, height: 1350, durationMs: null, altText: "Scoreboard", ...overrides });
const video = (overrides: Partial<MediaFacts> = {}): MediaFacts => ({ kind: "VIDEO", mimeType: "video/mp4", byteSize: 20_000_000, width: 1080, height: 1920, durationMs: 20_000, ...overrides });

describe("platform rules", () => {
  it("counts X text with URL and emoji weighting", () => {
    expect(weightedTextLength("hello")).toBe(5);
    expect(weightedTextLength("see https://exact-stat.com/markets/abc?x=1")).toBe(4 + 23);
    expect(weightedTextLength("🔥🔥")).toBe(4);
    expect(validateText("X", "a".repeat(280))).toEqual([]);
    expect(validateText("X", "a".repeat(281))[0]).toMatch(/281\/280/);
  });

  it("requires media on Instagram and TikTok but not X", () => {
    expect(validateMediaSet("X", [])).toEqual([]);
    expect(validateMediaSet("INSTAGRAM", [])).toContain("Instagram requires an image or video");
    expect(validateMediaSet("TIKTOK", [])).toContain("TikTok requires an image or video");
  });

  it("validates format, dimensions, duration, size and alt text", () => {
    expect(validateMediaForPlatform("INSTAGRAM", image())).toEqual([]);
    expect(validateMediaForPlatform("INSTAGRAM", image({ width: 1080, height: 1920 })).join()).toMatch(/aspect ratio/);
    expect(validateMediaForPlatform("INSTAGRAM", image({ mimeType: "image/webp" })).join()).toMatch(/does not accept image\/webp/);
    expect(validateMediaForPlatform("X", image({ altText: "" })).join()).toMatch(/alt text/);
    expect(validateMediaForPlatform("TIKTOK", video())).toEqual([]);
    expect(validateMediaForPlatform("TIKTOK", video({ durationMs: 1_000 })).join()).toMatch(/3–600 seconds/);
    expect(validateMediaForPlatform("TIKTOK", video({ durationMs: null })).join()).toMatch(/duration could not be read/);
    expect(validateMediaForPlatform("X", video({ byteSize: 600 * 1024 * 1024 })).join()).toMatch(/exceeds 512MB/);
    expect(validateMediaSet("X", [image(), video()]).join()).toMatch(/cannot mix/);
    expect(validateMediaSet("X", [image(), image(), image(), image(), image()]).join()).toMatch(/at most 4 images/);
  });
});

describe("content hash", () => {
  const base = { body: "Predict the exact number.", socialAccountId: "acc_1", media: [{ mediaAssetId: "m1", position: 0, sha256: "aa", sourceUrl: "https://cdn/x.png", altText: "alt" }] };

  it("is stable for identical content and normalizes line endings", () => {
    expect(computeContentHash(base)).toBe(computeContentHash({ ...base, body: "Predict the exact number.\r\n" }));
    expect(composePostText({ body: "  a\r\nb  " })).toBe("a\nb");
  });

  it("changes when text, destination, media, order or alt text change", () => {
    const original = computeContentHash(base);
    expect(computeContentHash({ ...base, body: "Predict the exact number!" })).not.toBe(original);
    expect(computeContentHash({ ...base, socialAccountId: "acc_2" })).not.toBe(original);
    expect(computeContentHash({ ...base, media: [] })).not.toBe(original);
    expect(computeContentHash({ ...base, media: [{ ...base.media[0], altText: "other" }] })).not.toBe(original);
    const two = { ...base, media: [...base.media, { mediaAssetId: "m2", position: 1, sha256: "bb", sourceUrl: "https://cdn/y.png", altText: null }] };
    const swapped = { ...two, media: [{ ...two.media[0], position: 1 }, { ...two.media[1], position: 0 }] };
    expect(computeContentHash(two)).not.toBe(computeContentHash(swapped));
  });

  it("binds approval to the file fingerprint, not the mutable URL", () => {
    const original = computeContentHash(base);
    expect(computeContentHash({ ...base, media: [{ ...base.media[0], sourceUrl: "https://cdn/changed.png" }] })).toBe(original);
    expect(computeContentHash({ ...base, media: [{ ...base.media[0], sha256: "cc" }] })).not.toBe(original);
    expect(() => computeContentHash({ ...base, media: [{ ...base.media[0], sha256: null }] })).toThrow(/fingerprint/);
  });
});

describe("publishing safeguards", () => {
  const exactStatReality: SafeguardProductReality = { status: "CURRENT", readiness: "PUBLIC_DEMO", publicParticipationAvailable: false, verifiedDestinationUrls: ["https://exact-stat.com"] };
  const check = (text: string, brandKey = "exactstat", productReality: SafeguardProductReality = exactStatReality) => evaluateSafeguards({ brandKey, platform: "X", text, productReality });

  it("passes verified social prediction copy", () => {
    expect(check("What's your exact number for tonight's total? Demo $ simulation — https://exact-stat.com/markets").blocks).toEqual([]);
  });

  it("blocks unverified links, participation CTAs and offers", () => {
    expect(check("Read more at https://example.com/promo").blocks.join()).toMatch(/not a verified destination/);
    expect(check("Sign up and play now").blocks.join()).toMatch(/participation CTA/);
    expect(check("Use promo code EXACT for 20% off").blocks.join()).toMatch(/offer/);
    expect(check("Proud to be in partnership with the league").blocks.join()).toMatch(/Partnership/);
  });

  it("enforces ExactStat Demo $ and no real-money claims", () => {
    expect(check("Deposit now and cash out real money").blocks.join()).toMatch(/real-money/);
    expect(check("Players won $500 last night").blocks.join()).toMatch(/customer winnings|Demo \$/);
    expect(check("The pool is $1,200").blocks.join()).toMatch(/labeled as Demo \$/);
    expect(check("The Demo $ pool is $1,200 (simulated)").blocks).toEqual([]);
    expect(check("Live betting is open").blocks.join()).toMatch(/live wagering/);
    expect(check("ExactStat Demo $ simulation — not real money, not a sportsbook, no deposits.").blocks).toEqual([]);
    expect(check("Not real money? Deposit now anyway").blocks.join()).toMatch(/real-money/);
  });

  it("requires CURRENT Product Reality for availability claims on other brands", () => {
    expect(check("New merch available now", "team-m8tes", null).blocks.join()).toMatch(/Availability\/sales claim/);
    expect(check("Who had the loudest section tonight?", "stadium-slop", null)).toEqual({ blocks: [], warnings: ["No CURRENT Product Reality for this brand; product capability claims cannot be verified"] });
  });
});

describe("pilot channel mapping", () => {
  const channel: BufferChannel = { id: "ch", organizationId: "org", name: "ExactStat", displayName: null, service: "twitter", type: "profile", descriptor: "", externalLink: null, timezone: "UTC", isDisconnected: false, isLocked: false, isQueuePaused: false, hasActiveMemberDevice: false, metadata: null };

  it("only allows the three pilot slots", () => {
    expect(pilotForSlot("exactstat:X")?.service).toBe("twitter");
    expect(pilotForSlot("team-m8tes:INSTAGRAM")?.service).toBe("instagram");
    expect(pilotForSlot("stadium-slop:TIKTOK")?.service).toBe("tiktok");
    expect(pilotForSlot("exactstat:INSTAGRAM")).toBeNull();
    expect(channelMappingErrors({ inventorySlotKey: "exactstat:INSTAGRAM", platform: "INSTAGRAM", handle: null, brand: { key: "exactstat" } }, { ...channel, service: "instagram" })[0]).toMatch(/not a Buffer pilot channel/);
  });

  it("verifies service, handle and connection", () => {
    const account = { inventorySlotKey: "exactstat:X", platform: "X", handle: "@exactstat", brand: { key: "exactstat" } };
    expect(channelMappingErrors(account, channel)).toEqual([]);
    expect(channelMappingErrors(account, { ...channel, service: "instagram" }).join()).toMatch(/expected twitter/);
    expect(channelMappingErrors(account, { ...channel, name: "someoneelse" }).join()).toMatch(/does not match/);
    expect(channelMappingErrors(account, { ...channel, isDisconnected: true }).join()).toMatch(/disconnected/);
  });
});
