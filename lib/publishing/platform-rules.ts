/**
 * Conservative per-platform posting rules for Buffer-distributed channels.
 * Limits follow Buffer's published character-limit and media guidance; where a network is stricter
 * than Buffer, the stricter value wins. Values are intentionally centralized so the generator,
 * previews, media validation and the submission gate all agree.
 */
export type PublishPlatform = "X" | "INSTAGRAM" | "TIKTOK";

export type MediaKind = "IMAGE" | "GIF" | "VIDEO";

export type MediaFacts = {
  kind: MediaKind;
  mimeType: string;
  byteSize: number | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  altText?: string | null;
};

export type PlatformRule = {
  platform: PublishPlatform;
  bufferService: "twitter" | "instagram" | "tiktok";
  label: string;
  maxTextLength: number;
  /** X counts URLs as 23 and most emoji as 2. */
  weightedText: boolean;
  requiresMedia: boolean;
  maxImages: number;
  maxVideos: number;
  allowMixedMedia: boolean;
  imageMimeTypes: string[];
  videoMimeTypes: string[];
  maxImageBytes: number;
  maxGifBytes: number;
  maxVideoBytes: number;
  minVideoMs: number;
  maxVideoMs: number;
  minImageDimension: number;
  /** width / height bounds */
  minAspectRatio: number;
  maxAspectRatio: number;
  requiresAltText: boolean;
  generationGuidance: string;
};

const MB = 1024 * 1024;

export const PLATFORM_RULES: Record<PublishPlatform, PlatformRule> = {
  X: {
    platform: "X",
    bufferService: "twitter",
    label: "X",
    maxTextLength: 280,
    weightedText: true,
    requiresMedia: false,
    maxImages: 4,
    maxVideos: 1,
    allowMixedMedia: false,
    imageMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"],
    videoMimeTypes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 5 * MB,
    maxGifBytes: 15 * MB,
    maxVideoBytes: 512 * MB,
    minVideoMs: 500,
    maxVideoMs: 140_000,
    minImageDimension: 4,
    minAspectRatio: 1 / 3,
    maxAspectRatio: 3,
    requiresAltText: true,
    generationGuidance: "Max 280 weighted characters (each URL counts as 23, emoji count as 2). One idea per post. Up to 4 images or 1 video; text-only is allowed.",
  },
  INSTAGRAM: {
    platform: "INSTAGRAM",
    bufferService: "instagram",
    label: "Instagram",
    maxTextLength: 2200,
    weightedText: false,
    requiresMedia: true,
    maxImages: 10,
    maxVideos: 1,
    allowMixedMedia: false,
    imageMimeTypes: ["image/jpeg", "image/png"],
    videoMimeTypes: ["video/mp4", "video/quicktime"],
    maxImageBytes: 8 * MB,
    maxGifBytes: 0,
    maxVideoBytes: 300 * MB,
    minVideoMs: 3_000,
    maxVideoMs: 90_000,
    minImageDimension: 320,
    minAspectRatio: 4 / 5,
    maxAspectRatio: 1.91,
    requiresAltText: true,
    generationGuidance: "Caption up to 2200 characters; links in captions are not clickable. Requires an image or video. Feed images 4:5 to 1.91:1. Reels require one vertical video (3–90 seconds).",
  },
  TIKTOK: {
    platform: "TIKTOK",
    bufferService: "tiktok",
    label: "TikTok",
    maxTextLength: 2200,
    weightedText: false,
    requiresMedia: true,
    maxImages: 35,
    maxVideos: 1,
    allowMixedMedia: false,
    imageMimeTypes: ["image/jpeg", "image/webp"],
    videoMimeTypes: ["video/mp4", "video/quicktime", "video/webm"],
    maxImageBytes: 20 * MB,
    maxGifBytes: 0,
    maxVideoBytes: 1024 * MB,
    minVideoMs: 3_000,
    maxVideoMs: 600_000,
    minImageDimension: 360,
    minAspectRatio: 9 / 16 - 0.01,
    maxAspectRatio: 16 / 9 + 0.01,
    requiresAltText: false,
    generationGuidance: "Caption up to 2200 characters for video. Requires one video (3 seconds–10 minutes, vertical 9:16 preferred) or a photo carousel. Hook in the first line; links are not clickable.",
  },
};

export function isPublishPlatform(value: string | null | undefined): value is PublishPlatform {
  return value === "X" || value === "INSTAGRAM" || value === "TIKTOK";
}

export function platformRule(platform: string): PlatformRule | null {
  return isPublishPlatform(platform) ? PLATFORM_RULES[platform] : null;
}

const URL_PATTERN = /https?:\/\/[^\s]+/gi;
const WIDE_CHAR = /\p{Extended_Pictographic}/u;

/** Approximates X's weighted length: URLs = 23, emoji and CJK = 2, everything else = 1. */
export function weightedTextLength(text: string) {
  const withoutUrls = text.replace(URL_PATTERN, "");
  const urlCount = (text.match(URL_PATTERN) ?? []).length;
  let length = urlCount * 23;
  for (const segment of segmentGraphemes(withoutUrls)) {
    const code = segment.codePointAt(0) ?? 0;
    const cjk = code >= 0x1100 && (code <= 0x115f || (code >= 0x2e80 && code <= 0xa4cf) || (code >= 0xac00 && code <= 0xd7a3) || (code >= 0xf900 && code <= 0xfaff) || (code >= 0xff00 && code <= 0xff60));
    length += WIDE_CHAR.test(segment) || cjk ? 2 : 1;
  }
  return length;
}

function segmentGraphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

export function textLength(platform: PublishPlatform, text: string) {
  return PLATFORM_RULES[platform].weightedText ? weightedTextLength(text) : Array.from(text).length;
}

export function validateText(platform: PublishPlatform, text: string): string[] {
  const rule = PLATFORM_RULES[platform];
  const errors: string[] = [];
  const trimmed = text.trim();
  if (!trimmed && !rule.requiresMedia) errors.push(`${rule.label} post text is empty`);
  const length = textLength(platform, text);
  if (length > rule.maxTextLength) errors.push(`${rule.label} text is ${length}/${rule.maxTextLength} characters`);
  return errors;
}

/** Validates one asset against a platform. Unknown facts fail closed for required checks. */
export function validateMediaForPlatform(platform: PublishPlatform, media: MediaFacts): string[] {
  const rule = PLATFORM_RULES[platform];
  const errors: string[] = [];
  const mime = media.mimeType.toLowerCase();
  if (media.kind === "VIDEO") {
    if (!rule.videoMimeTypes.includes(mime)) errors.push(`${rule.label} does not accept ${mime} video`);
    if (media.byteSize === null) errors.push("Video size is unknown");
    else if (media.byteSize > rule.maxVideoBytes) errors.push(`${rule.label} video exceeds ${Math.round(rule.maxVideoBytes / MB)}MB`);
    if (media.durationMs === null) errors.push("Video duration could not be read");
    else if (media.durationMs < rule.minVideoMs || media.durationMs > rule.maxVideoMs) errors.push(`${rule.label} video must be ${rule.minVideoMs / 1000}–${rule.maxVideoMs / 1000} seconds (is ${(media.durationMs / 1000).toFixed(1)}s)`);
  } else {
    const gif = media.kind === "GIF" || mime === "image/gif";
    if (gif && rule.maxGifBytes === 0) errors.push(`${rule.label} does not accept GIFs`);
    else if (!gif && !rule.imageMimeTypes.includes(mime)) errors.push(`${rule.label} does not accept ${mime} images`);
    const maxBytes = gif ? rule.maxGifBytes : rule.maxImageBytes;
    if (media.byteSize === null) errors.push("Image size is unknown");
    else if (maxBytes > 0 && media.byteSize > maxBytes) errors.push(`${rule.label} ${gif ? "GIF" : "image"} exceeds ${Math.round(maxBytes / MB)}MB`);
    if (rule.requiresAltText && !media.altText?.trim()) errors.push(`${rule.label} images need alt text`);
  }
  if (media.width === null || media.height === null) errors.push("Dimensions could not be read");
  else {
    if (Math.min(media.width, media.height) < rule.minImageDimension) errors.push(`${rule.label} media must be at least ${rule.minImageDimension}px on the short side`);
    const ratio = media.width / media.height;
    if (ratio < rule.minAspectRatio || ratio > rule.maxAspectRatio) errors.push(`${rule.label} aspect ratio ${ratio.toFixed(2)} is outside ${rule.minAspectRatio.toFixed(2)}–${rule.maxAspectRatio.toFixed(2)}`);
  }
  return errors;
}

/** Validates the full attachment set (counts, mixing, required media) for a platform. */
export function validateMediaSet(platform: PublishPlatform, media: MediaFacts[]): string[] {
  const rule = PLATFORM_RULES[platform];
  const errors: string[] = [];
  const videos = media.filter((item) => item.kind === "VIDEO").length;
  const images = media.length - videos;
  if (rule.requiresMedia && media.length === 0) errors.push(`${rule.label} requires an image or video`);
  if (videos > rule.maxVideos) errors.push(`${rule.label} allows at most ${rule.maxVideos} video`);
  if (images > rule.maxImages) errors.push(`${rule.label} allows at most ${rule.maxImages} images`);
  if (!rule.allowMixedMedia && videos > 0 && images > 0) errors.push(`${rule.label} cannot mix images and video in one post`);
  if (platform === "X" && media.some((item) => item.kind === "GIF") && media.length > 1) errors.push("X allows a GIF only as the single attachment");
  media.forEach((item, index) => validateMediaForPlatform(platform, item).forEach((error) => errors.push(`Media ${index + 1}: ${error}`)));
  return errors;
}

export function platformRequirementsForContext(platforms: PublishPlatform[]) {
  return platforms.map((platform) => {
    const rule = PLATFORM_RULES[platform];
    return { platform, maxTextLength: rule.maxTextLength, requiresMedia: rule.requiresMedia, guidance: rule.generationGuidance };
  });
}
