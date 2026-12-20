import { describe, expect, it, vi } from "vitest";
import { assertPublicHttpsUrl, imageDimensions, isPrivateAddress, MediaProbeError, mp4Facts, probeMediaUrl, sniffMime } from "./media-probe";

const publicResolver = async () => ["93.184.216.34"];

function png(width: number, height: number) {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(bytes.buffer).setUint32(16, width);
  new DataView(bytes.buffer).setUint32(20, height);
  return bytes;
}

function box(type: string, body: Uint8Array) {
  const out = new Uint8Array(8 + body.length);
  new DataView(out.buffer).setUint32(0, out.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(body, 8);
  return out;
}

function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}

function mp4(durationSeconds: number, width: number, height: number) {
  const mvhd = new Uint8Array(100);
  new DataView(mvhd.buffer).setUint32(12, 1000);
  new DataView(mvhd.buffer).setUint32(16, durationSeconds * 1000);
  const tkhd = new Uint8Array(84);
  new DataView(tkhd.buffer).setUint32(76, width * 65536);
  new DataView(tkhd.buffer).setUint32(80, height * 65536);
  const ftyp = box("ftyp", new TextEncoder().encode("isom\0\0\0\0isom"));
  return concat(ftyp, box("moov", concat(box("mvhd", mvhd), box("trak", box("tkhd", tkhd)))));
}

describe("SSRF guard", () => {
  it("rejects non-https, credentials, ports and private hosts", async () => {
    await expect(assertPublicHttpsUrl("http://cdn.example.com/a.png", publicResolver)).rejects.toThrow(/https/);
    await expect(assertPublicHttpsUrl("https://user:pw@cdn.example.com/a.png", publicResolver)).rejects.toThrow(/credentials/);
    await expect(assertPublicHttpsUrl("https://cdn.example.com:8443/a.png", publicResolver)).rejects.toThrow(/port/);
    await expect(assertPublicHttpsUrl("https://localhost/a.png", publicResolver)).rejects.toThrow(/not public/);
    await expect(assertPublicHttpsUrl("https://internal.example.com/a.png", async () => ["10.0.0.5"])).rejects.toThrow(/not public/);
    await expect(assertPublicHttpsUrl("https://169.254.169.254/latest", publicResolver)).rejects.toThrow(/not public/);
    await expect(assertPublicHttpsUrl("https://cdn.example.com/a.png", publicResolver)).resolves.toBeInstanceOf(URL);
  });

  it("classifies private address ranges", () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.1.1", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) expect(isPrivateAddress(address)).toBe(true);
    for (const address of ["8.8.8.8", "93.184.216.34", "2606:4700::1111"]) expect(isPrivateAddress(address)).toBe(false);
  });
});

describe("format sniffing", () => {
  it("detects files by magic bytes and reads dimensions", () => {
    expect(sniffMime(png(10, 10))).toBe("image/png");
    expect(imageDimensions("image/png", png(1080, 1350))).toEqual({ width: 1080, height: 1350 });
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00]);
    expect(sniffMime(gif)).toBe("image/gif");
    expect(imageDimensions("image/gif", gif)).toEqual({ width: 320, height: 240 });
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x05, 0x46, 0x04, 0x38, 0x03]);
    expect(sniffMime(jpeg)).toBe("image/jpeg");
    expect(imageDimensions("image/jpeg", jpeg)).toEqual({ width: 1080, height: 1350 });
    expect(sniffMime(new TextEncoder().encode("<html>"))).toBeNull();
  });

  it("reads MP4 duration and track dimensions", () => {
    const bytes = mp4(15, 1080, 1920);
    expect(sniffMime(bytes)).toBe("video/mp4");
    expect(mp4Facts(bytes)).toEqual({ durationMs: 15_000, width: 1080, height: 1920 });
  });
});

describe("probeMediaUrl", () => {
  it("probes a public PNG, hashes it and ignores the declared content-type", async () => {
    const bytes = png(1200, 1200);
    const fetch = vi.fn(async (_url: URL | RequestInfo, init?: RequestInit) => init?.method === "HEAD"
      ? new Response(null, { status: 200, headers: { "content-length": String(bytes.length), "content-type": "text/plain" } })
      : new Response(bytes, { status: 200 }));
    const probed = await probeMediaUrl("https://cdn.example.com/card", { fetch: fetch as unknown as typeof globalThis.fetch, resolve: publicResolver });
    expect(probed).toMatchObject({ kind: "IMAGE", mimeType: "image/png", width: 1200, height: 1200, byteSize: bytes.length, fileName: "card.png" });
    expect(probed.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("re-checks redirect targets against the SSRF guard", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://metadata.internal/x" } }));
    await expect(probeMediaUrl("https://cdn.example.com/a.png", { fetch: fetch as unknown as typeof globalThis.fetch, resolve: publicResolver })).rejects.toBeInstanceOf(MediaProbeError);
  });

  it("rejects files that are not images or videos", async () => {
    const fetch = vi.fn(async (_url: URL | RequestInfo, init?: RequestInit) => init?.method === "HEAD" ? new Response(null, { status: 200, headers: { "content-length": "6" } }) : new Response("<html>", { status: 200 }));
    await expect(probeMediaUrl("https://cdn.example.com/a.png", { fetch: fetch as unknown as typeof globalThis.fetch, resolve: publicResolver })).rejects.toThrow(/not a recognized/);
  });

  it("refuses a file that cannot be fully fingerprinted", async () => {
    const fetch = vi.fn(async (_url: URL | RequestInfo, init?: RequestInit) => init?.method === "HEAD"
      ? new Response(null, { status: 200, headers: { "content-length": String(26 * 1024 * 1024) } })
      : new Response(png(10, 10), { status: 200 }));
    await expect(probeMediaUrl("https://cdn.example.com/huge.png", { fetch: fetch as unknown as typeof globalThis.fetch, resolve: publicResolver })).rejects.toThrow(/25 MB/);
  });
});
