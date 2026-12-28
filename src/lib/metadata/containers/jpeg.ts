/**
 * JPEG container: segment-level parsing and lossless metadata stripping.
 * The compressed image data (SOS → EOI) is copied byte-for-byte, so pixels
 * are never re-encoded.
 */
import { ascii, bytesOf, concat, decodeLatin1, decodeUtf8, indexOfBytes, u16be } from "../../utils/bytes";
import { EXIF_HEADER, stripExifHeader } from "../exif-tiff";
import { parseIrb } from "../payload-parsers";
import { emptyScan, type ContainerScan, type RawElement, type StripPlan, type StripResult } from "./types";

const XMP_NS = "http://ns.adobe.com/xap/1.0/\0";
const XMP_EXT_NS = "http://ns.adobe.com/xmp/extension/\0";
const C2PA = bytesOf("c2pa");

function markerName(m: number): string {
  if (m >= 0xe0 && m <= 0xef) return `APP${m - 0xe0}`;
  if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return `SOF${m - 0xc0}`;
  const names: Record<number, string> = { 0xc4: "DHT", 0xcc: "DAC", 0xdb: "DQT", 0xdd: "DRI", 0xda: "SOS", 0xfe: "COM", 0xd9: "EOI", 0xd8: "SOI" };
  return names[m] ?? `0xFF${m.toString(16).toUpperCase()}`;
}

/** Locate the end of entropy-coded data (just after EOI). Returns -1 when missing. */
function findEoi(b: Uint8Array, from: number): number {
  let i = from;
  while (i < b.length - 1) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1];
    if (m === 0x00 || m === 0xff || (m >= 0xd0 && m <= 0xd7)) {
      i += m === 0xff ? 1 : 2;
      continue;
    }
    if (m === 0xd9) return i + 2;
    // Another marker segment (progressive JPEG: DHT, SOS, ...). Skip its header.
    if (i + 4 > b.length) return -1;
    i += 2 + u16be(b, i + 2);
  }
  return -1;
}

export function scanJpeg(b: Uint8Array): ContainerScan {
  const scan = emptyScan("jpeg", ["exif", "gps", "xmp", "iptc", "icc", "c2pa", "comment", "thumbnail", "makernote", "other"]);
  scan.hasAlpha = false;
  const els: RawElement[] = [{ id: "soi", label: "Start of image", kind: "structure", start: 0, end: 2 }];
  const iccChunks: { seq: number; data: Uint8Array }[] = [];
  const c2paInstances = new Set<number>();
  const xmpExtended: Uint8Array[] = [];
  let o = 2;
  let idx = 0;
  while (o < b.length) {
    if (b[o] !== 0xff) {
      scan.warnings.push("Unexpected bytes between JPEG segments.");
      break;
    }
    while (b[o + 1] === 0xff && o + 1 < b.length) o++; // fill bytes
    const m = b[o + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      o += 2;
      continue;
    }
    if (m === 0xd9) {
      els.push({ id: `eoi`, label: "End of image", kind: "structure", start: o, end: o + 2 });
      o += 2;
      break;
    }
    if (o + 4 > b.length) break;
    const len = u16be(b, o + 2);
    const end = o + 2 + len;
    if (len < 2 || end > b.length) {
      scan.warnings.push(`Truncated ${markerName(m)} segment.`);
      break;
    }
    const p = b.subarray(o + 4, end);
    const id = `seg${idx++}`;

    if (m === 0xda) {
      // SOS: entropy coded data until EOI.
      const eoi = findEoi(b, end);
      const stop = eoi < 0 ? b.length : eoi;
      if (eoi < 0) scan.warnings.push("End-of-image marker not found; the file may be truncated.");
      els.push({ id, label: "Compressed image data", kind: "image", start: o, end: stop });
      o = stop;
      if (stop < b.length) {
        const trailer = b.subarray(stop);
        const isPadding = trailer.every((x) => x === 0);
        els.push({
          id: "trailer",
          label: isPadding ? "Padding after end of image" : "Data after end of image (secondary images / vendor data)",
          kind: "other",
          start: stop,
          end: b.length,
        });
        if (!isPadding && indexOfBytes(trailer, C2PA) >= 0) scan.warnings.push("Trailing data mentions C2PA.");
      }
      o = b.length;
      break;
    }

    let kind: RawElement["kind"] = "other";
    let label = markerName(m);
    if (m === 0xe0) {
      const sig = ascii(p, 0, 5);
      if (sig === "JFIF\0") {
        kind = "structure";
        label = "APP0 JFIF header";
      } else if (sig === "JFXX\0") {
        kind = "thumbnail";
        label = "APP0 JFXX thumbnail";
        scan.thumbnails++;
      } else label = "APP0 application data";
    } else if (m === 0xe1) {
      if (ascii(p, 0, 6) === "Exif\0\0" || ascii(p, 0, 6) === "Exif\0\xff") {
        kind = "exif";
        label = "APP1 EXIF";
        scan.exif.push(p.subarray(6));
      } else if (ascii(p, 0, XMP_NS.length) === XMP_NS) {
        kind = "xmp";
        label = "APP1 XMP";
        scan.xmp.push(decodeUtf8(p.subarray(XMP_NS.length)));
      } else if (ascii(p, 0, XMP_EXT_NS.length) === XMP_EXT_NS) {
        kind = "xmp";
        label = "APP1 Extended XMP";
        // 32 byte GUID + 4 byte full length + 4 byte offset
        xmpExtended.push(p.subarray(XMP_EXT_NS.length + 40));
      } else label = "APP1 application data";
    } else if (m === 0xe2) {
      if (ascii(p, 0, 12) === "ICC_PROFILE\0") {
        kind = "icc";
        label = "APP2 ICC color profile";
        iccChunks.push({ seq: p[12], data: p.subarray(14) });
      } else if (ascii(p, 0, 4) === "MPF\0") {
        label = "APP2 Multi-Picture Format index";
      } else if (ascii(p, 0, 4) === "FPXR") {
        label = "APP2 FlashPix data";
      }
    } else if (m === 0xeb) {
      // APP11 JPEG XT / JUMBF (C2PA Content Credentials)
      const isJp = p[0] === 0x4a && p[1] === 0x50;
      const instance = isJp ? u16be(p, 2) : -1;
      if (isJp && (indexOfBytes(p, C2PA, 0, Math.min(p.length, 512)) >= 0 || c2paInstances.has(instance))) {
        c2paInstances.add(instance);
        kind = "c2pa";
        label = "APP11 JUMBF (C2PA Content Credentials)";
        scan.c2pa.push(p);
      } else label = "APP11 JUMBF / JPEG XT data";
    } else if (m === 0xed) {
      if (ascii(p, 0, 14) === "Photoshop 3.0\0") {
        kind = "iptc";
        label = "APP13 Photoshop / IPTC";
        for (const r of parseIrb(p.subarray(14))) {
          if (r.id === 0x0404) scan.iptc.push(r.data);
          if (r.id === 0x0409 || r.id === 0x040c) scan.thumbnails++;
        }
      } else label = "APP13 application data";
    } else if (m === 0xee) {
      if (ascii(p, 0, 5) === "Adobe") {
        kind = "structure"; // color transform flag — required for correct decoding
        label = "APP14 Adobe color transform";
      }
    } else if (m === 0xfe) {
      kind = "comment";
      label = "COM comment";
      const raw = p;
      let text = decodeUtf8(raw);
      if (text.includes("�")) text = decodeLatin1(raw);
      scan.comments.push(text.replace(/\0+$/, ""));
    } else if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      kind = "structure";
      label = `${markerName(m)} frame header`;
      if (p.length >= 5) {
        scan.height = u16be(p, 1);
        scan.width = u16be(p, 3);
      }
    } else if (m === 0xdb || m === 0xc4 || m === 0xdd || m === 0xcc) {
      kind = "structure";
      label = `${markerName(m)} table`;
    } else if (m >= 0xe0 && m <= 0xef) {
      const sig = ascii(p, 0, 16).replace(/[^\x20-\x7e]/g, "");
      label = `${markerName(m)} application data${sig ? ` (${sig.slice(0, 12)})` : ""}`;
    }
    els.push({ id, label, kind, start: o, end });
    o = end;
  }

  if (iccChunks.length) {
    iccChunks.sort((a, c) => a.seq - c.seq);
    scan.icc = concat(iccChunks.map((c) => c.data));
  }
  if (xmpExtended.length) scan.xmp.push(decodeUtf8(concat(xmpExtended)));
  scan.elements = els;
  scan.complete = o >= b.length;
  return scan;
}

function exifSegment(tiff: Uint8Array): Uint8Array | null {
  const len = 2 + EXIF_HEADER.length + tiff.length;
  if (len > 0xffff) return null;
  return concat([new Uint8Array([0xff, 0xe1, len >> 8, len & 0xff]), EXIF_HEADER, tiff]);
}

export function stripJpeg(b: Uint8Array, scan: ContainerScan, plan: StripPlan): StripResult {
  const warnings: string[] = [];
  const parts: Uint8Array[] = [];
  let exifWritten = false;
  let mpfKeptAt = -1;
  let removedAfterMpf = false;
  for (const el of scan.elements) {
    if (el.kind === "exif") {
      if (plan.exif === undefined) {
        parts.push(b.subarray(el.start, el.end));
      } else if (plan.exif && !exifWritten) {
        const seg = exifSegment(stripExifHeader(plan.exif));
        if (seg) parts.push(seg);
        else warnings.push("Rebuilt EXIF block too large for a JPEG segment; EXIF dropped.");
        exifWritten = true;
      } else if (mpfKeptAt >= 0) removedAfterMpf = true;
      continue;
    }
    if (el.kind !== "image" && el.kind !== "structure" && plan.remove.has(el.kind)) {
      if (mpfKeptAt >= 0 && el.id !== "trailer") removedAfterMpf = true;
      continue;
    }
    if (el.label.startsWith("APP2 Multi-Picture")) mpfKeptAt = parts.length;
    parts.push(b.subarray(el.start, el.end));
  }
  if (mpfKeptAt >= 0 && removedAfterMpf) {
    warnings.push("Multi-Picture (MPF) data was kept but segments after it changed; secondary images may not be addressable.");
  }
  return { bytes: concat(parts), warnings };
}
