/**
 * PNG / APNG container: chunk-level parsing and lossless metadata stripping.
 * Image data chunks (IDAT, fdAT ...) are copied unchanged.
 */
import { ascii, bytesOf, concat, crc32, decodeLatin1, decodeUtf8, u32be, writeU32be } from "../../utils/bytes";
import { stripExifHeader } from "../exif-tiff";
import { emptyScan, type ContainerScan, type RawElement, type StripPlan, type StripResult } from "./types";

const STRUCTURE = new Set([
  "IHDR", "PLTE", "IDAT", "IEND", "tRNS", "acTL", "fcTL", "fdAT", "gAMA", "cHRM", "sRGB", "cICP", "mDCv", "cLLi",
  "sBIT", "pHYs", "bKGD", "hIST", "sPLT",
]);

const IMAGE_DATA = new Set(["IDAT", "fdAT"]);

export function scanPng(b: Uint8Array): ContainerScan {
  const scan = emptyScan("png", ["exif", "gps", "xmp", "icc", "c2pa", "text", "other"]);
  const els: RawElement[] = [{ id: "sig", label: "PNG signature", kind: "structure", start: 0, end: 8 }];
  let o = 8;
  let i = 0;
  let sawEnd = false;
  let idatCount = 0;
  while (o + 12 <= b.length) {
    const len = u32be(b, o);
    const type = ascii(b, o + 4, 4);
    const ds = o + 8;
    const end = ds + len + 4;
    if (end > b.length || !/^[A-Za-z]{4}$/.test(type)) {
      scan.warnings.push("Truncated or malformed PNG chunk.");
      break;
    }
    const d = b.subarray(ds, ds + len);
    const id = `c${i++}`;
    let kind: RawElement["kind"];
    let label = `${type} chunk`;
    if (type === "IHDR" && len >= 13) {
      scan.width = u32be(d, 0);
      scan.height = u32be(d, 4);
      const colorType = d[9];
      scan.hasAlpha = colorType === 4 || colorType === 6;
      kind = "structure";
      label = "IHDR image header";
    } else if (type === "tRNS") {
      scan.hasAlpha = true;
      kind = "structure";
    } else if (type === "acTL" && len >= 8) {
      scan.frameCount = u32be(d, 0);
      scan.animated = (scan.frameCount ?? 0) > 1;
      kind = "structure";
      label = "acTL animation control";
    } else if (IMAGE_DATA.has(type)) {
      kind = "image";
      label = type === "IDAT" ? "IDAT image data" : "fdAT animation frame data";
      idatCount++;
    } else if (type === "eXIf" || type === "exIf" || type === "zxIf") {
      kind = "exif";
      label = "eXIf EXIF data";
      if (type !== "zxIf") scan.exif.push(stripExifHeader(d));
    } else if (type === "iCCP") {
      kind = "icc";
      label = "iCCP color profile";
      const nul = d.indexOf(0);
      if (nul > 0 && nul + 2 <= d.length) {
        scan.icc = d.subarray(nul + 2);
        scan.iccCompressed = true;
      }
    } else if (type === "caBX") {
      kind = "c2pa";
      label = "caBX C2PA Content Credentials";
      scan.c2pa.push(d);
    } else if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
      const nul = d.indexOf(0);
      const keyword = nul > 0 ? decodeLatin1(d.subarray(0, nul)) : "(no keyword)";
      kind = "text";
      label = `${type} "${keyword}"`;
      if (type === "tEXt") {
        scan.texts.push({ keyword, text: decodeLatin1(d.subarray(nul + 1)), utf8: false });
      } else if (type === "zTXt") {
        scan.texts.push({ keyword, compressed: d.subarray(nul + 2), utf8: false });
      } else {
        const compressed = d[nul + 1] === 1;
        let p = nul + 3;
        const langEnd = d.indexOf(0, p);
        p = langEnd + 1;
        const tkEnd = d.indexOf(0, p);
        p = tkEnd + 1;
        const body = d.subarray(Math.max(0, p));
        if (keyword === "XML:com.adobe.xmp") {
          kind = "xmp";
          label = "iTXt XMP packet";
          if (!compressed) scan.xmp.push(decodeUtf8(body));
          else scan.texts.push({ keyword, compressed: body, utf8: true });
        } else if (compressed) scan.texts.push({ keyword, compressed: body, utf8: true });
        else scan.texts.push({ keyword, text: decodeUtf8(body), utf8: true });
      }
      if (/^raw profile type (iptc|8bim)$/i.test(keyword)) label += " (IPTC)";
    } else if (type === "tIME") {
      kind = "text";
      label = "tIME last-modified timestamp";
      if (len >= 7) {
        const y = (d[0] << 8) | d[1];
        const pad = (n: number) => String(n).padStart(2, "0");
        scan.texts.push({ keyword: "Modification time (tIME)", text: `${y}-${pad(d[2])}-${pad(d[3])} ${pad(d[4])}:${pad(d[5])}:${pad(d[6])} UTC`, utf8: false });
      }
    } else if (STRUCTURE.has(type)) {
      kind = "structure";
      if (type === "IEND") sawEnd = true;
    } else {
      // Unknown chunks: ancillary (lowercase first letter) are safe to drop.
      const ancillary = type.charCodeAt(0) >= 97;
      kind = ancillary ? "other" : "structure";
      label = `${type} ${ancillary ? "private/ancillary chunk" : "critical chunk"}`;
    }
    els.push({ id, label, kind, start: o, end });
    o = end;
    if (type === "IEND") break;
  }
  if (o < b.length) {
    els.push({ id: "trailer", label: "Data after IEND", kind: "other", start: o, end: b.length });
  }
  if (!idatCount) scan.warnings.push("No image data chunks found.");
  scan.elements = els;
  scan.complete = sawEnd;
  return scan;
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  writeU32be(out, 0, data.length);
  out.set(bytesOf(type), 4);
  out.set(data, 8);
  writeU32be(out, 8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

export function stripPng(b: Uint8Array, scan: ContainerScan, plan: StripPlan): StripResult {
  const parts: Uint8Array[] = [];
  let exifWritten = false;
  for (const el of scan.elements) {
    if (el.kind === "exif") {
      if (plan.exif === undefined) parts.push(b.subarray(el.start, el.end));
      else if (plan.exif && !exifWritten) {
        parts.push(pngChunk("eXIf", stripExifHeader(plan.exif)));
        exifWritten = true;
      }
      continue;
    }
    if (el.kind !== "image" && el.kind !== "structure" && plan.remove.has(el.kind)) continue;
    parts.push(b.subarray(el.start, el.end));
  }
  return { bytes: concat(parts), warnings: [] };
}
