import type { FormatInfo, ImageFormat } from "@/types/image";
import { ascii } from "./bytes";

export const FORMATS: Record<ImageFormat, FormatInfo> = {
  jpeg: { format: "jpeg", label: "JPEG", mime: "image/jpeg", extension: "jpg" },
  png: { format: "png", label: "PNG", mime: "image/png", extension: "png" },
  webp: { format: "webp", label: "WebP", mime: "image/webp", extension: "webp" },
  gif: { format: "gif", label: "GIF", mime: "image/gif", extension: "gif" },
  bmp: { format: "bmp", label: "BMP", mime: "image/bmp", extension: "bmp" },
  tiff: { format: "tiff", label: "TIFF", mime: "image/tiff", extension: "tif" },
  avif: { format: "avif", label: "AVIF", mime: "image/avif", extension: "avif" },
  heic: { format: "heic", label: "HEIC/HEIF", mime: "image/heic", extension: "heic" },
  svg: { format: "svg", label: "SVG", mime: "image/svg+xml", extension: "svg" },
};

/** File extensions we accept in the picker (signature is still verified). */
export const ACCEPT_ATTRIBUTE = [
  "image/*",
  ".jpg",
  ".jpeg",
  ".jfif",
  ".png",
  ".webp",
  ".gif",
  ".bmp",
  ".tif",
  ".tiff",
  ".avif",
  ".heic",
  ".heif",
  ".svg",
].join(",");

const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1", "mif2"]);
const AVIF_BRANDS = new Set(["avif", "avis"]);

/**
 * Identify an image format from its leading bytes. Returns null when the
 * signature does not match any supported format.
 */
export function detectFormat(head: Uint8Array): ImageFormat | null {
  if (head.length < 4) return null;
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return "jpeg";
  if (head[0] === 0x89 && ascii(head, 1, 3) === "PNG" && head[4] === 0x0d && head[5] === 0x0a) return "png";
  if (ascii(head, 0, 4) === "GIF8") return "gif";
  if (ascii(head, 0, 4) === "RIFF" && ascii(head, 8, 4) === "WEBP") return "webp";
  if (head[0] === 0x42 && head[1] === 0x4d && head.length >= 26) {
    // "BM" + plausible DIB header size
    const dib = head[14] | (head[15] << 8);
    if ([12, 40, 52, 56, 64, 108, 124].includes(dib)) return "bmp";
  }
  if ((ascii(head, 0, 2) === "II" && head[2] === 42 && head[3] === 0) || (ascii(head, 0, 2) === "MM" && head[2] === 0 && head[3] === 42)) {
    return "tiff";
  }
  if (ascii(head, 4, 4) === "ftyp") {
    const boxSize = (head[0] << 24) | (head[1] << 16) | (head[2] << 8) | head[3];
    const major = ascii(head, 8, 4);
    const brands = [major];
    for (let o = 16; o + 4 <= Math.min(boxSize, head.length); o += 4) brands.push(ascii(head, o, 4));
    if (brands.some((b) => AVIF_BRANDS.has(b))) return "avif";
    if (brands.some((b) => HEIF_BRANDS.has(b))) return "heic";
    return null;
  }
  // SVG: text based. Skip BOM / whitespace / XML declaration / comments.
  const text = new TextDecoder("utf-8", { fatal: false }).decode(head.subarray(0, Math.min(head.length, 4096)));
  const trimmed = text.replace(/^﻿/, "").trimStart();
  if (trimmed.startsWith("<")) {
    const withoutProlog = trimmed
      .replace(/<\?xml[\s\S]*?\?>/g, "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<!DOCTYPE[\s\S]*?>/gi, "")
      .trimStart();
    if (/^<svg[\s>]/i.test(withoutProlog)) return "svg";
  }
  return null;
}

export function formatInfo(format: ImageFormat): FormatInfo {
  return FORMATS[format];
}

export function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

export function stripExtension(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(0, i) : name;
}

const EXT_TO_FORMAT: Record<string, ImageFormat> = {
  jpg: "jpeg",
  jpeg: "jpeg",
  jfif: "jpeg",
  jpe: "jpeg",
  png: "png",
  webp: "webp",
  gif: "gif",
  bmp: "bmp",
  dib: "bmp",
  tif: "tiff",
  tiff: "tiff",
  avif: "avif",
  heic: "heic",
  heif: "heic",
  svg: "svg",
};

export function formatFromExtension(name: string): ImageFormat | null {
  return EXT_TO_FORMAT[extensionOf(name)] ?? null;
}
