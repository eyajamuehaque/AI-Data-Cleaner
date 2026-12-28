/**
 * Format-aware metadata removal.
 *
 * JPEG, PNG, WebP and GIF are cleaned losslessly: metadata segments/chunks are
 * removed and the compressed pixel data is copied untouched.
 * HEIC, AVIF and TIFF cannot be rewritten safely in the browser and are
 * re-encoded by the caller (reported as such). BMP has nothing to strip
 * except an optional ICC profile.
 */
import type { ImageFormat } from "@/types/image";
import type { CleaningOptions, MetadataBlockKind } from "@/types/metadata";
import { formatBytes } from "../utils/file-size";
import { stripGif } from "./containers/gif";
import { stripJpeg } from "./containers/jpeg";
import { stripPng } from "./containers/png";
import type { ContainerScan, StripPlan } from "./containers/types";
import { stripWebp } from "./containers/webp";
import { rebuildExif, type ExifRemoval, type ParsedTiff } from "./exif-tiff";

export const STANDARD_OPTIONS: CleaningOptions = {
  mode: "standard",
  removeGps: true,
  removeCamera: true,
  removeSoftware: true,
  removeDateTime: true,
  removeCreator: true,
  removeOtherExif: true,
  removeXmp: true,
  removeIptc: true,
  removeC2pa: true,
  removeComments: true,
  removeIcc: false,
  removeOther: true,
  fallbackFormat: "png",
};

export function exifRemovalFrom(o: CleaningOptions): ExifRemoval {
  return {
    gps: o.removeGps,
    camera: o.removeCamera,
    software: o.removeSoftware,
    creation: o.removeDateTime,
    personal: o.removeCreator,
    technical: o.removeOtherExif,
  };
}

export function removedKinds(o: CleaningOptions): Set<MetadataBlockKind> {
  const s = new Set<MetadataBlockKind>(["thumbnail"]);
  if (o.removeXmp) s.add("xmp");
  if (o.removeIptc) s.add("iptc");
  if (o.removeC2pa) s.add("c2pa");
  if (o.removeComments) {
    s.add("comment");
    s.add("text");
  }
  if (o.removeIcc) s.add("icc");
  if (o.removeOther) s.add("other");
  return s;
}

export type CleanOutcome =
  | { kind: "bytes"; bytes: Uint8Array; method: "lossless-strip" | "unchanged"; notes: string[] }
  | { kind: "reencode"; reason: string; notes: string[] };

const LOSSLESS: ImageFormat[] = ["jpeg", "png", "webp", "gif"];

export function cleanBytes(
  bytes: Uint8Array,
  scan: ContainerScan,
  tiff: ParsedTiff | null,
  options: CleaningOptions,
): CleanOutcome {
  const format = scan.format;
  const notes: string[] = [];
  if (format === "heic") {
    return {
      kind: "reencode",
      reason: "Browsers cannot write HEIC files, and metadata items cannot be removed from HEIC safely in the browser.",
      notes,
    };
  }
  if (format === "avif") {
    return { kind: "reencode", reason: "AVIF metadata items cannot be removed without rewriting the container; the pixels are re-encoded instead.", notes };
  }
  if (format === "tiff") {
    return { kind: "reencode", reason: "TIFF metadata is part of the file structure; a fresh TIFF without metadata is written from the decoded pixels.", notes };
  }
  if (format === "bmp") {
    if (scan.icc && options.removeIcc) return { kind: "reencode", reason: "Removing the embedded ICC profile from a BMP requires rewriting the bitmap.", notes };
    notes.push("BMP files cannot carry EXIF, XMP, IPTC or comments. The file was already free of removable metadata and is unchanged.");
    return { kind: "bytes", bytes, method: "unchanged", notes };
  }
  if (!LOSSLESS.includes(format)) throw new Error(`Unsupported format for byte-level cleaning: ${format}`);

  const remove = removedKinds(options);
  let exif: Uint8Array | null | undefined = undefined;
  if (scan.exif.length) {
    if (tiff) {
      const r = rebuildExif(tiff, exifRemovalFrom(options));
      exif = r.tiff;
      if (r.tiff && r.onlyOrientation) notes.push("Kept only the EXIF Orientation tag so the image still displays upright without re-encoding.");
      else if (r.tiff) notes.push(`EXIF rewritten: kept ${r.keptTags} tag(s), removed ${r.droppedTags}. Embedded thumbnail and MakerNote are always removed.`);
      else notes.push("EXIF removed completely.");
    } else {
      exif = null;
      notes.push("Unparseable EXIF block removed.");
    }
  }

  const plan: StripPlan = { remove, exif };
  const result =
    format === "jpeg"
      ? stripJpeg(bytes, scan, plan)
      : format === "png"
        ? stripPng(bytes, scan, plan)
        : format === "webp"
          ? stripWebp(bytes, scan, plan)
          : stripGif(bytes, scan, plan);

  const removedEls = scan.elements.filter((e) => e.kind !== "image" && e.kind !== "structure" && (remove.has(e.kind) || (e.kind === "exif" && exif === null)));
  for (const e of removedEls) notes.push(`Removed ${e.label} (${formatBytes(e.end - e.start)}).`);
  notes.push(...result.warnings);
  notes.push("Compressed image data was copied unchanged (no re-encoding, no quality loss).");
  return { kind: "bytes", bytes: result.bytes, method: "lossless-strip", notes };
}
