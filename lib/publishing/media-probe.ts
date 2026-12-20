import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { MediaKind } from "./platform-rules";

export type ProbedMedia = {
  url: string;
  fileName: string;
  kind: MediaKind;
  mimeType: string;
  byteSize: number | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  sha256: string | null;
};

export class MediaProbeError extends Error {}

const MAX_HASHED_BYTES = 25 * 1024 * 1024;
const MAX_REDIRECTS = 3;

type FetchLike = typeof fetch;
type Resolver = (host: string) => Promise<string[]>;

const defaultResolver: Resolver = async (host) => (await lookup(host, { all: true })).map((entry) => entry.address);

export function isPrivateAddress(address: string) {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const lower = address.toLowerCase();
  if (lower.startsWith("::ffff:")) return isPrivateAddress(lower.slice(7));
  return lower === "::" || lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb") || lower.startsWith("ff");
}

/** Rejects non-https URLs, credentials, non-default ports and hosts that resolve to private/link-local ranges. */
export async function assertPublicHttpsUrl(raw: string, resolve: Resolver = defaultResolver) {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new MediaProbeError("Media URL is not a valid URL");
  }
  if (url.protocol !== "https:") throw new MediaProbeError("Media URL must use https");
  if (url.username || url.password) throw new MediaProbeError("Media URL must not contain credentials");
  if (url.port && url.port !== "443") throw new MediaProbeError("Media URL must use the default https port");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new MediaProbeError("Media URL host is not public");
  const addresses = isIP(host) ? [host] : await resolve(host).catch(() => { throw new MediaProbeError("Media URL host could not be resolved"); });
  if (!addresses.length || addresses.some(isPrivateAddress)) throw new MediaProbeError("Media URL host is not public");
  return url;
}

async function guardedFetch(fetchImpl: FetchLike, resolve: Resolver, raw: string, init: RequestInit): Promise<{ response: Response; url: URL }> {
  let current = await assertPublicHttpsUrl(raw, resolve);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await fetchImpl(current, { ...init, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new MediaProbeError("Media URL redirected without a location");
      current = await assertPublicHttpsUrl(new URL(location, current).toString(), resolve);
      continue;
    }
    return { response, url: current };
  }
  throw new MediaProbeError("Media URL redirected too many times");
}

async function readBody(response: Response, limit: number) {
  if (!response.body) return new Uint8Array(await response.arrayBuffer()).slice(0, limit);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (total < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const out = new Uint8Array(Math.min(total, limit));
  let offset = 0;
  for (const chunk of chunks) {
    const slice = chunk.subarray(0, Math.min(chunk.byteLength, out.length - offset));
    out.set(slice, offset);
    offset += slice.byteLength;
    if (offset >= out.length) break;
  }
  return out;
}

export function sniffMime(bytes: Uint8Array): string | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(0, 4) === "\x1a\x45\xdf\xa3") return "video/webm";
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (brand === "qt  ") return "video/quicktime";
    if (["heic", "heix", "mif1", "msf1"].includes(brand)) return "image/heic";
    if (brand === "avif") return "image/avif";
    return "video/mp4";
  }
  return null;
}

function u16be(bytes: Uint8Array, offset: number) { return (bytes[offset] << 8) | bytes[offset + 1]; }
function u32be(bytes: Uint8Array, offset: number) { return ((bytes[offset] << 24) >>> 0) + (bytes[offset + 1] << 16) + (bytes[offset + 2] << 8) + bytes[offset + 3]; }
function u24le(bytes: Uint8Array, offset: number) { return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16); }

export function imageDimensions(mime: string, bytes: Uint8Array): { width: number; height: number } | null {
  if (mime === "image/png" && bytes.length >= 24) return { width: u32be(bytes, 16), height: u32be(bytes, 20) };
  if (mime === "image/gif" && bytes.length >= 10) return { width: bytes[6] | (bytes[7] << 8), height: bytes[8] | (bytes[9] << 8) };
  if (mime === "image/webp" && bytes.length >= 30) {
    const chunk = String.fromCharCode(...bytes.subarray(12, 16));
    if (chunk === "VP8X") return { width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 };
    if (chunk === "VP8 ") return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
    if (chunk === "VP8L") {
      const b = bytes.subarray(21, 25);
      return { width: 1 + (((b[1] & 0x3f) << 8) | b[0]), height: 1 + (((b[3] & 0xf) << 10) | (b[2] << 2) | ((b[1] & 0xc0) >> 6)) };
    }
  }
  if (mime === "image/jpeg") {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      const marker = bytes[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
      const length = u16be(bytes, offset + 2);
      if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: u16be(bytes, offset + 5), width: u16be(bytes, offset + 7) };
      offset += 2 + length;
    }
  }
  return null;
}

/** Reads duration (mvhd) and the largest track dimensions (tkhd) from ISO-BMFF / QuickTime bytes. */
export function mp4Facts(bytes: Uint8Array): { durationMs: number | null; width: number | null; height: number | null } {
  let durationMs: number | null = null;
  let width: number | null = null;
  let height: number | null = null;
  const containers = new Set(["moov", "trak", "mdia", "edts"]);
  const walk = (start: number, end: number) => {
    let offset = start;
    while (offset + 8 <= end) {
      let size = u32be(bytes, offset);
      const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
      let header = 8;
      if (size === 1 && offset + 16 <= end) { size = u32be(bytes, offset + 12) + u32be(bytes, offset + 8) * 2 ** 32; header = 16; }
      if (size === 0) size = end - offset;
      if (size < header) return;
      const boxEnd = Math.min(offset + size, end);
      if (containers.has(type)) walk(offset + header, boxEnd);
      else if (type === "mvhd" && boxEnd - offset >= header + 20) {
        const version = bytes[offset + header];
        const body = offset + header + 4;
        const timescale = version === 1 ? u32be(bytes, body + 16) : u32be(bytes, body + 8);
        const duration = version === 1 ? u32be(bytes, body + 20) * 2 ** 32 + u32be(bytes, body + 24) : u32be(bytes, body + 12);
        if (timescale > 0) durationMs = Math.round((duration / timescale) * 1000);
      } else if (type === "tkhd") {
        const version = bytes[offset + header];
        const dims = offset + header + (version === 1 ? 88 : 76);
        if (dims + 8 <= boxEnd) {
          const w = u32be(bytes, dims) / 65536;
          const h = u32be(bytes, dims + 4) / 65536;
          if (w > 0 && h > 0 && w * h > (width ?? 0) * (height ?? 0)) { width = Math.round(w); height = Math.round(h); }
        }
      }
      offset += size;
    }
  };
  walk(0, bytes.length);
  return { durationMs, width, height };
}

function findTopLevelMoov(bytes: Uint8Array) {
  for (let i = 0; i + 8 <= bytes.length; i += 1) {
    if (bytes[i + 4] === 0x6d && bytes[i + 5] === 0x6f && bytes[i + 6] === 0x6f && bytes[i + 7] === 0x76) {
      const size = u32be(bytes, i);
      if (size > 8 && i + size <= bytes.length) return bytes.subarray(i, i + size);
    }
  }
  return null;
}

function kindForMime(mime: string): MediaKind {
  if (mime.startsWith("video/")) return "VIDEO";
  if (mime === "image/gif") return "GIF";
  return "IMAGE";
}

function fileNameFrom(url: URL, mime: string) {
  const last = decodeURIComponent(url.pathname.split("/").filter(Boolean).pop() ?? "");
  const cleaned = last.replace(/[^\w.\-]+/g, "_").slice(0, 120);
  if (cleaned && /\.[a-z0-9]{2,5}$/i.test(cleaned)) return cleaned;
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" }[mime] ?? "bin";
  return `${cleaned || "media"}.${ext}`;
}

/**
 * Inspects a publicly hosted media file without trusting its extension or Content-Type:
 * sniffs magic bytes, reads dimensions/duration and hashes files up to 25MB.
 * WebM duration and HEIC/AVIF dimensions are not parsed and fail platform validation closed.
 */
export async function probeMediaUrl(raw: string, deps: { fetch?: FetchLike; resolve?: Resolver } = {}): Promise<ProbedMedia> {
  const fetchImpl = deps.fetch ?? fetch;
  const resolve = deps.resolve ?? defaultResolver;
  const head = await guardedFetch(fetchImpl, resolve, raw, { method: "HEAD" }).catch((error) => {
    if (error instanceof MediaProbeError) throw error;
    return null;
  });
  const declaredLength = Number(head?.response.headers.get("content-length") ?? NaN);
  const knownLength = Number.isFinite(declaredLength) && declaredLength > 0 ? declaredLength : null;
  if (knownLength !== null && knownLength > MAX_HASHED_BYTES) {
    throw new MediaProbeError("Media file is larger than 25 MB and cannot be fingerprinted");
  }
  // Always download the whole file (capped) so the approval fingerprint is the file bytes, not the URL.
  const { response, url } = await guardedFetch(fetchImpl, resolve, raw, { method: "GET" });
  if (!response.ok) throw new MediaProbeError(`Media URL returned HTTP ${response.status}`);
  const bytes = await readBody(response, MAX_HASHED_BYTES + 1);
  if (bytes.length > MAX_HASHED_BYTES) throw new MediaProbeError("Media file is larger than 25 MB and cannot be fingerprinted");
  if (knownLength !== null && bytes.length !== knownLength) throw new MediaProbeError("Media download was incomplete and could not be fingerprinted");
  const mime = sniffMime(bytes);
  if (!mime) throw new MediaProbeError("File is not a recognized image or video format");
  const byteSize = bytes.length;
  const kind = kindForMime(mime);
  let width: number | null = null;
  let height: number | null = null;
  let durationMs: number | null = null;
  if (kind === "VIDEO") {
    if (mime !== "video/webm") {
      const moov = findTopLevelMoov(bytes);
      if (moov) ({ durationMs, width, height } = mp4Facts(moov));
    }
  } else {
    const dims = imageDimensions(mime, bytes);
    width = dims?.width ?? null;
    height = dims?.height ?? null;
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  return { url: url.toString(), fileName: fileNameFrom(url, mime), kind, mimeType: mime, byteSize, width, height, durationMs, sha256 };
}

/** Re-downloads a public file and returns its current fingerprint. Used immediately before Buffer upload. */
export async function fingerprintMediaUrl(raw: string, deps: { fetch?: FetchLike; resolve?: Resolver } = {}) {
  return probeMediaUrl(raw, deps);
}
