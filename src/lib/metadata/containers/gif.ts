/**
 * GIF container: block-level parsing and lossless metadata stripping.
 * Frames, palettes and loop settings are preserved so animation survives.
 */
import { ascii, concat, decodeLatin1, decodeUtf8, u16le } from "../../utils/bytes";
import { emptyScan, type ContainerScan, type RawElement, type StripPlan, type StripResult } from "./types";

/** Skip a sequence of data sub-blocks; returns offset after the terminator. */
function skipSubBlocks(b: Uint8Array, o: number): number {
  while (o < b.length) {
    const n = b[o];
    if (n === 0) return o + 1;
    o += n + 1;
  }
  return -1;
}

function readSubBlocks(b: Uint8Array, o: number, end: number): Uint8Array {
  const parts: Uint8Array[] = [];
  while (o < end && b[o] !== 0) {
    parts.push(b.subarray(o + 1, o + 1 + b[o]));
    o += b[o] + 1;
  }
  return concat(parts);
}

export function scanGif(b: Uint8Array): ContainerScan {
  const scan = emptyScan("gif", ["xmp", "icc", "c2pa", "comment", "other"]);
  scan.hasAlpha = false;
  if (b.length < 13) {
    scan.warnings.push("GIF header truncated.");
    return scan;
  }
  scan.width = u16le(b, 6);
  scan.height = u16le(b, 8);
  const packed = b[10];
  let o = 13;
  if (packed & 0x80) o += 3 * (1 << ((packed & 7) + 1));
  const els: RawElement[] = [{ id: "hdr", label: "Header & global palette", kind: "structure", start: 0, end: o }];
  let frames = 0;
  let i = 0;
  let sawTrailer = false;
  while (o < b.length) {
    const intro = b[o];
    const id = `b${i++}`;
    if (intro === 0x3b) {
      els.push({ id, label: "Trailer", kind: "structure", start: o, end: o + 1 });
      o++;
      sawTrailer = true;
      break;
    }
    if (intro === 0x2c) {
      if (o + 10 > b.length) break;
      const lp = b[o + 9];
      let p = o + 10;
      if (lp & 0x80) p += 3 * (1 << ((lp & 7) + 1));
      p += 1; // LZW minimum code size
      const end = skipSubBlocks(b, p);
      if (end < 0) {
        scan.warnings.push("GIF frame data truncated.");
        break;
      }
      frames++;
      els.push({ id, label: `Frame ${frames} image data`, kind: "image", start: o, end });
      o = end;
      continue;
    }
    if (intro === 0x21) {
      const labelByte = b[o + 1];
      const end = skipSubBlocks(b, o + 2);
      if (end < 0) {
        scan.warnings.push("GIF extension truncated.");
        break;
      }
      let kind: RawElement["kind"] = "other";
      let label = "Extension";
      if (labelByte === 0xf9) {
        kind = "structure";
        label = "Graphic control (timing/transparency)";
        if (b[o + 3] & 1) scan.hasAlpha = true;
      } else if (labelByte === 0x01) {
        kind = "structure";
        label = "Plain text extension";
      } else if (labelByte === 0xfe) {
        kind = "comment";
        label = "Comment extension";
        const raw = readSubBlocks(b, o + 2, end);
        let text = decodeUtf8(raw);
        if (text.includes("�")) text = decodeLatin1(raw);
        scan.comments.push(text);
      } else if (labelByte === 0xff && b[o + 2] === 11) {
        const appId = ascii(b, o + 3, 11);
        if (appId === "NETSCAPE2.0" || appId === "ANIMEXTS1.0") {
          kind = "structure";
          label = "Animation loop settings";
        } else if (appId === "XMP DataXMP") {
          kind = "xmp";
          label = "XMP application extension";
          // XMP in GIF is stored raw; sub-block length bytes are part of the text.
          const raw = b.subarray(o + 14, end);
          const text = decodeUtf8(raw);
          const s = text.indexOf("<x:xmpmeta");
          const e = text.indexOf("</x:xmpmeta>");
          scan.xmp.push(s >= 0 && e > s ? text.slice(s, e + 12) : text);
        } else if (appId === "ICCRGBG1012") {
          kind = "icc";
          label = "ICC color profile extension";
          scan.icc = readSubBlocks(b, o + 14, end);
        } else if (appId.startsWith("C2PA")) {
          kind = "c2pa";
          label = "C2PA Content Credentials extension";
          scan.c2pa.push(readSubBlocks(b, o + 14, end));
        } else {
          label = `Application extension "${appId.replace(/[^\x20-\x7e]/g, "?")}"`;
        }
      }
      els.push({ id, label, kind, start: o, end });
      o = end;
      continue;
    }
    scan.warnings.push("Unknown GIF block; parsing stopped.");
    break;
  }
  if (sawTrailer && o < b.length) els.push({ id: "trailer", label: "Data after GIF trailer", kind: "other", start: o, end: b.length });
  scan.frameCount = frames;
  scan.animated = frames > 1;
  scan.elements = els;
  scan.complete = sawTrailer;
  return scan;
}

export function stripGif(b: Uint8Array, scan: ContainerScan, plan: StripPlan): StripResult {
  const parts: Uint8Array[] = [];
  for (const el of scan.elements) {
    if (el.kind !== "image" && el.kind !== "structure" && plan.remove.has(el.kind)) continue;
    parts.push(b.subarray(el.start, el.end));
  }
  return { bytes: concat(parts), warnings: [] };
}
