/**
 * WebP (RIFF) container: chunk-level parsing and lossless metadata stripping.
 */
import { ascii, bytesOf, concat, decodeUtf8, u32le, writeU32le } from "../../utils/bytes";
import { stripExifHeader } from "../exif-tiff";
import { emptyScan, type ContainerScan, type RawElement, type StripPlan, type StripResult } from "./types";

const FLAG_ICC = 0x20;
const FLAG_ALPHA = 0x10;
const FLAG_EXIF = 0x08;
const FLAG_XMP = 0x04;
const FLAG_ANIM = 0x02;

export function scanWebp(b: Uint8Array): ContainerScan {
  const scan = emptyScan("webp", ["exif", "gps", "xmp", "icc", "c2pa", "other"]);
  scan.hasAlpha = false;
  const els: RawElement[] = [{ id: "riff", label: "RIFF/WEBP header", kind: "structure", start: 0, end: 12 }];
  const riffEnd = Math.min(b.length, 8 + u32le(b, 4));
  let o = 12;
  let i = 0;
  let frames = 0;
  while (o + 8 <= riffEnd) {
    const fourcc = ascii(b, o, 4);
    const size = u32le(b, o + 4);
    const ds = o + 8;
    const end = ds + size + (size & 1);
    if (ds + size > b.length) {
      scan.warnings.push(`Truncated ${fourcc.trim()} chunk.`);
      break;
    }
    const d = b.subarray(ds, ds + size);
    let kind: RawElement["kind"] = "other";
    let label = `${fourcc.trim()} chunk`;
    switch (fourcc) {
      case "VP8X":
        kind = "structure";
        label = "VP8X extended header";
        if (size >= 10) {
          if (d[0] & FLAG_ALPHA) scan.hasAlpha = true;
          if (d[0] & FLAG_ANIM) scan.animated = true;
          scan.width = 1 + (d[4] | (d[5] << 8) | (d[6] << 16));
          scan.height = 1 + (d[7] | (d[8] << 8) | (d[9] << 16));
        }
        break;
      case "VP8 ":
        kind = "image";
        label = "VP8 lossy image data";
        if (size >= 10 && !scan.width) {
          scan.width = (d[6] | (d[7] << 8)) & 0x3fff;
          scan.height = (d[8] | (d[9] << 8)) & 0x3fff;
        }
        break;
      case "VP8L":
        kind = "image";
        label = "VP8L lossless image data";
        if (size >= 5) {
          const bits = d[1] | (d[2] << 8) | (d[3] << 16) | (d[4] << 24);
          if (!scan.width) {
            scan.width = (bits & 0x3fff) + 1;
            scan.height = ((bits >> 14) & 0x3fff) + 1;
          }
          if ((bits >> 28) & 1) scan.hasAlpha = true;
        }
        break;
      case "ALPH":
        kind = "image";
        label = "ALPH alpha channel";
        scan.hasAlpha = true;
        break;
      case "ANIM":
        kind = "structure";
        label = "ANIM animation parameters";
        scan.animated = true;
        break;
      case "ANMF":
        kind = "image";
        label = "ANMF animation frame";
        frames++;
        break;
      case "ICCP":
        kind = "icc";
        label = "ICCP color profile";
        scan.icc = d;
        break;
      case "EXIF":
        kind = "exif";
        label = "EXIF metadata";
        scan.exif.push(stripExifHeader(d));
        break;
      case "XMP ":
        kind = "xmp";
        label = "XMP metadata";
        scan.xmp.push(decodeUtf8(d));
        break;
      case "C2PA":
        kind = "c2pa";
        label = "C2PA Content Credentials";
        scan.c2pa.push(d);
        break;
      default:
        label = `${fourcc.replace(/[^\x20-\x7e]/g, "?").trim()} unknown chunk`;
    }
    els.push({ id: `c${i++}`, label, kind, start: o, end: Math.min(end, b.length) });
    o = end;
  }
  if (frames) scan.frameCount = frames;
  if (riffEnd < b.length) els.push({ id: "trailer", label: "Data after RIFF container", kind: "other", start: riffEnd, end: b.length });
  scan.elements = els;
  scan.complete = o >= riffEnd;
  return scan;
}

function chunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.length & 1;
  const out = new Uint8Array(8 + data.length + pad);
  out.set(bytesOf(fourcc), 0);
  writeU32le(out, 4, data.length);
  out.set(data, 8);
  return out;
}

export function stripWebp(b: Uint8Array, scan: ContainerScan, plan: StripPlan): StripResult {
  const parts: Uint8Array[] = [];
  let vp8xIndex = -1;
  let hasExif = false;
  let hasXmp = false;
  let hasIcc = false;
  let exifWritten = false;
  for (const el of scan.elements) {
    if (el.id === "riff") continue;
    if (el.kind === "exif") {
      if (plan.exif === undefined) {
        parts.push(b.subarray(el.start, el.end));
        hasExif = true;
      } else if (plan.exif && !exifWritten) {
        parts.push(chunk("EXIF", stripExifHeader(plan.exif)));
        hasExif = true;
        exifWritten = true;
      }
      continue;
    }
    if (el.kind !== "image" && el.kind !== "structure" && plan.remove.has(el.kind)) continue;
    if (el.kind === "xmp") hasXmp = true;
    if (el.kind === "icc") hasIcc = true;
    if (ascii(b, el.start, 4) === "VP8X") {
      vp8xIndex = parts.length;
      parts.push(b.slice(el.start, el.end)); // copy: flags will be edited
      continue;
    }
    parts.push(b.subarray(el.start, el.end));
  }
  if (vp8xIndex >= 0) {
    const v = parts[vp8xIndex];
    let flags = v[8];
    flags = hasIcc ? flags | FLAG_ICC : flags & ~FLAG_ICC;
    flags = hasExif ? flags | FLAG_EXIF : flags & ~FLAG_EXIF;
    flags = hasXmp ? flags | FLAG_XMP : flags & ~FLAG_XMP;
    v[8] = flags;
  }
  const body = concat(parts);
  const header = new Uint8Array(12);
  header.set(bytesOf("RIFF"), 0);
  writeU32le(header, 4, body.length + 4);
  header.set(bytesOf("WEBP"), 8);
  return { bytes: concat([header, body]), warnings: [] };
}
