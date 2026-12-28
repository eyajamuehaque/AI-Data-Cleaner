import { stripExtension } from "../utils/format-detection";

const RESERVED = /[<>:"/\\|?*\u0000-\u001f]/g;

export function sanitizeName(name: string): string {
  const s = name.replace(RESERVED, "-").replace(/\s+/g, " ").replace(/^[.\s]+|[.\s]+$/g, "").slice(0, 120);
  return s || "image";
}

export const EXTENSIONS: Record<string, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  avif: "avif",
  gif: "gif",
  bmp: "bmp",
  tiff: "tif",
  svg: "svg",
  heic: "heic",
  pdf: "pdf",
};

/**
 * Build an output filename. With a custom base name and several files, files
 * are numbered: "<base>-001.png". Otherwise "<original>-cleaned.<ext>".
 */
export function outputName(originalName: string, ext: string, baseName: string, index: number, total: number): string {
  const base = baseName.trim() ? sanitizeName(baseName.trim()) : null;
  if (base) return total > 1 ? `${base}-${String(index + 1).padStart(3, "0")}.${ext}` : `${base}.${ext}`;
  return `${sanitizeName(stripExtension(originalName))}-cleaned.${ext}`;
}

/** Ensure names are unique inside a batch / ZIP. */
export function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const key = n.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (!count) return n;
    const dot = n.lastIndexOf(".");
    return dot > 0 ? `${n.slice(0, dot)}-${count + 1}${n.slice(dot)}` : `${n}-${count + 1}`;
  });
}
