/**
 * Builds a MetadataReport from raw image bytes. Pure (no DOM) except SVG,
 * which is routed to the main thread by the caller.
 */
import type { ImageFormat } from "@/types/image";
import type { BlockSummary, MetadataBlockKind, MetadataField, MetadataReport } from "@/types/metadata";
import { bytesOf, decodeLatin1, decodeUtf8, indexOfBytes } from "../utils/bytes";
import { scanGif } from "./containers/gif";
import { scanIsobmff } from "./containers/isobmff";
import { scanJpeg } from "./containers/jpeg";
import { scanPng } from "./containers/png";
import { scanBmp, scanTiffFile } from "./containers/tiff-bmp";
import type { ContainerScan } from "./containers/types";
import { scanWebp } from "./containers/webp";
import { exifTagInfo, TAG_MAKERNOTE, TIFF_STRUCTURE_TAGS } from "./exif-tags";
import { formatEntryValue, getOrientation, gpsPosition, gpsTagLabel, parseTiff, type ParsedTiff } from "./exif-tiff";
import {
  aiSourceTypeMention,
  aiToolMention,
  clip,
  iccFields,
  inflate,
  iptcFields,
  pngTextField,
  xmpFields,
} from "./payload-parsers";

export const ALL_KINDS: MetadataBlockKind[] = ["exif", "gps", "xmp", "iptc", "icc", "c2pa", "comment", "text", "thumbnail", "makernote", "other"];

/** Tags shown elsewhere or meaningless to users. */
const SKIP_FIELD_TAGS = new Set([0x8769, 0x8825, 0xa005, 0x02bc, 0x83bb, 0x8649, 0x8773, 0x014a, 0x0201, 0x0202, 0xea1c, 0xea1d]);

export function scanContainer(bytes: Uint8Array, format: ImageFormat): ContainerScan {
  switch (format) {
    case "jpeg":
      return scanJpeg(bytes);
    case "png":
      return scanPng(bytes);
    case "webp":
      return scanWebp(bytes);
    case "gif":
      return scanGif(bytes);
    case "heic":
    case "avif":
      return scanIsobmff(bytes, format);
    case "tiff":
      return scanTiffFile(bytes);
    case "bmp":
      return scanBmp(bytes);
    case "svg":
      throw new Error("SVG must be scanned with scanSvg on the main thread.");
  }
}

export function exifFields(t: ParsedTiff, isTiffFile: boolean): MetadataField[] {
  const fields: MetadataField[] = [];
  const push = (entries: ParsedTiff["ifd0"]) => {
    for (const e of entries) {
      if (SKIP_FIELD_TAGS.has(e.tag)) continue;
      if (isTiffFile && TIFF_STRUCTURE_TAGS.has(e.tag)) continue;
      const info = exifTagInfo(e.tag);
      const value = e.tag === TAG_MAKERNOTE ? `${e.raw.length} bytes of proprietary manufacturer data` : formatEntryValue(e, t.little);
      if (!value) continue;
      fields.push({ key: `exif:${e.tag}`, label: info.label, value: clip(value), category: info.category === "gps" ? "location" : info.category, source: "EXIF" });
    }
  };
  push(t.ifd0);
  push(t.exif);
  const pos = gpsPosition(t);
  if (pos) {
    fields.push({
      key: "gps:position",
      label: "GPS Coordinates",
      value: `${pos.lat.toFixed(6)}, ${pos.lon.toFixed(6)}${pos.alt !== undefined ? ` (altitude ${pos.alt.toFixed(1)} m)` : ""}`,
      category: "location",
      source: "GPS",
    });
  }
  for (const e of t.gps) {
    if (pos && [1, 2, 3, 4, 5, 6].includes(e.tag)) continue;
    fields.push({ key: `gps:${e.tag}`, label: gpsTagLabel(e.tag), value: clip(formatEntryValue(e, t.little)), category: "location", source: "GPS" });
  }
  if (t.ifd1.length && !isTiffFile) {
    fields.push({
      key: "exif:thumbnail",
      label: "Embedded Thumbnail",
      value: t.thumbnailBytes ? `${t.thumbnailBytes} byte preview image (may show the un-cropped original)` : "Present",
      category: "personal",
      source: "EXIF",
    });
  }
  return fields;
}

export interface ReadResult {
  report: MetadataReport;
  scan: ContainerScan;
  tiff: ParsedTiff | null;
}

/** Read and categorise all metadata from a container scan. */
export async function buildReport(scan: ContainerScan, bytes: Uint8Array): Promise<ReadResult> {
  const fields: MetadataField[] = [];
  const ai: string[] = [];
  const warnings = [...scan.warnings];
  const isTiffFile = scan.format === "tiff";

  let tiff: ParsedTiff | null = null;
  if (scan.exif.length) {
    tiff = parseTiff(scan.exif[0]);
    if (tiff) {
      fields.push(...exifFields(tiff, isTiffFile));
      warnings.push(...tiff.warnings);
      for (const e of [...tiff.ifd0, ...tiff.exif]) {
        if (e.tag === 0x0131 || e.tag === 0x010e || e.tag === 0x9286) {
          const tool = aiToolMention(formatEntryValue(e, tiff.little));
          if (tool) ai.push(`EXIF ${exifTagInfo(e.tag).label} names an AI tool: "${tool}".`);
        }
      }
    } else warnings.push("An EXIF block exists but could not be parsed.");
    if (scan.exif.length > 1) warnings.push(`${scan.exif.length} separate EXIF blocks found.`);
  }
  for (const xml of scan.xmp) {
    const r = xmpFields(xml);
    fields.push(...r.fields);
    ai.push(...r.ai);
  }
  for (const iim of scan.iptc) fields.push(...iptcFields(iim));

  for (const t of scan.texts) {
    let text = t.text;
    if (text === undefined && t.compressed) {
      const raw = await inflate(t.compressed);
      text = raw ? (t.utf8 ? decodeUtf8(raw) : decodeLatin1(raw)) : `[compressed text, ${t.compressed.length} bytes — not decompressed]`;
    }
    if (t.keyword === "XML:com.adobe.xmp" && text) {
      const r = xmpFields(text);
      fields.push(...r.fields);
      ai.push(...r.ai);
      continue;
    }
    const { field, ai: hint } = pngTextField(t.keyword, text ?? "");
    fields.push(field);
    if (hint) ai.push(hint);
  }
  for (const c of scan.comments) {
    if (!c.trim()) continue;
    fields.push({ key: `comment:${fields.length}`, label: "Comment", value: clip(c), category: "personal", source: "Comment" });
    const tool = aiToolMention(c);
    if (tool) ai.push(`Embedded comment names an AI tool: "${tool}".`);
  }
  if (scan.icc) {
    let icc: Uint8Array | null = scan.icc;
    if (scan.iccCompressed) icc = await inflate(scan.icc);
    if (icc) fields.push(...iccFields(icc));
    else fields.push({ key: "icc:raw", label: "Color Profile", value: "Compressed profile present", category: "technical", source: "ICC" });
  }
  let c2paBytes = 0;
  for (const c of scan.c2pa) {
    c2paBytes += c.length;
    const text = decodeLatin1(c.subarray(0, Math.min(c.length, 2_000_000)));
    const st = aiSourceTypeMention(text);
    if (st) ai.push(`C2PA Content Credentials declare digital source type "${st}".`);
    const gen = text.match(/claim_generator[^\x20-\x7e]{0,4}[\x00-\x1f\x80-\xff]?([\x20-\x7e]{3,80})/);
    fields.push({
      key: `c2pa:${fields.length}`,
      label: "C2PA Manifest Store",
      value: `${c.length} bytes${gen ? ` — claim generator: ${gen[1]}` : ""}`,
      category: "provenance",
      source: "C2PA",
    });
  }
  if (scan.format === "svg") {
    // SVG fields are supplied separately by scanSvg.
  }

  const blocks = summariseBlocks(scan, tiff, fields, c2paBytes);
  if (scan.animated) warnings.push(`Animated image (${scan.frameCount ?? "multiple"} frames).`);

  const elements = scan.elements.map((e) => ({ id: e.id, label: e.label, bytes: Math.max(0, e.end - e.start), kind: e.kind }));
  // Heuristic signature hint for formats without structural C2PA detection.
  if (blocks.c2pa.status === "not-found" && indexOfBytes(bytes, bytesOf("c2pa.claim")) >= 0) {
    blocks.c2pa = { status: "detected", note: "C2PA signature bytes found outside a recognised container block." };
  }

  return {
    report: {
      format: scan.format,
      blocks,
      fields,
      elements,
      aiDeclarations: Array.from(new Set(ai)),
      warnings: Array.from(new Set(warnings)),
      orientation: tiff && !isTiffFile ? getOrientation(tiff) : undefined,
    },
    scan,
    tiff,
  };
}

function sumBytes(scan: ContainerScan, kind: MetadataBlockKind): { bytes: number; count: number } {
  let bytes = 0;
  let count = 0;
  for (const e of scan.elements) {
    if (e.kind === kind) {
      bytes += e.end - e.start;
      count++;
    }
  }
  return { bytes, count };
}

export function summariseBlocks(
  scan: ContainerScan,
  tiff: ParsedTiff | null,
  fields: MetadataField[],
  c2paBytes: number,
): Record<MetadataBlockKind, BlockSummary> {
  const blocks = {} as Record<MetadataBlockKind, BlockSummary>;
  const absent: BlockSummary = scan.complete ? { status: "not-found" } : { status: "not-inspected", note: "The file could not be fully parsed." };
  for (const kind of ALL_KINDS) {
    if (!scan.supports.has(kind)) {
      blocks[kind] = { status: "not-supported", note: `${scan.format.toUpperCase()} files cannot carry this data.` };
      continue;
    }
    const { bytes, count } = sumBytes(scan, kind);
    blocks[kind] = count ? { status: "detected", bytes, count } : { ...absent };
  }
  const isTiffFile = scan.format === "tiff";
  // EXIF in a TIFF file is the file structure itself; report only real metadata tags.
  if (isTiffFile) {
    const n = fields.filter((f) => f.source === "EXIF" || f.source === "GPS").length;
    blocks.exif = n ? { status: "detected", count: n } : { status: "not-found" };
  } else if (scan.exif.length && blocks.exif.status !== "detected") {
    blocks.exif = { status: "detected", count: scan.exif.length };
  }
  const gpsFields = fields.filter((f) => f.source === "GPS" || (f.source === "XMP" && /gps/i.test(f.key)));
  if (scan.supports.has("gps")) {
    blocks.gps = gpsFields.length ? { status: "detected", count: gpsFields.length } : { ...absent };
  }
  if (scan.supports.has("makernote")) {
    const mn = tiff ? [...tiff.ifd0, ...tiff.exif].find((e) => e.tag === TAG_MAKERNOTE) : undefined;
    blocks.makernote = mn ? { status: "detected", bytes: mn.raw.length } : { ...absent };
  }
  if (scan.supports.has("thumbnail")) {
    const exifThumb = tiff && !isTiffFile && tiff.ifd1.length ? 1 : 0;
    const total = scan.thumbnails + exifThumb;
    blocks.thumbnail = total ? { status: "detected", count: total, bytes: tiff?.thumbnailBytes || undefined } : { ...absent };
  }
  if (scan.xmp.length && blocks.xmp.status !== "detected") blocks.xmp = { status: "detected", count: scan.xmp.length };
  if (scan.iptc.length) blocks.iptc = { status: "detected", count: fields.filter((f) => f.source === "IPTC").length };
  else if (scan.supports.has("iptc") && blocks.iptc.status === "detected") {
    blocks.iptc = { ...blocks.iptc, note: "Photoshop resource block without IPTC records." };
  }
  if (scan.icc && blocks.icc.status !== "detected") blocks.icc = { status: "detected", bytes: scan.icc.length };
  if (scan.c2pa.length) blocks.c2pa = { status: "detected", bytes: c2paBytes, count: scan.c2pa.length };
  if (scan.comments.length && scan.supports.has("comment")) blocks.comment = { status: "detected", count: scan.comments.length };
  return blocks;
}
