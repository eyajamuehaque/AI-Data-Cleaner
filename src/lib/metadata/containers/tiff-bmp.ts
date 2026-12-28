/**
 * TIFF and BMP metadata scanners. Neither format can be rewritten losslessly
 * by AI Data Cleaner in a format-aware way, so cleaning uses a pixel re-encode into
 * a fresh file that contains no metadata (TIFF/BMP encoders written locally).
 */
import { ascii, bytesOf, decodeUtf8, indexOfBytes, u32le } from "../../utils/bytes";
import { parseTiff, readNumber } from "../exif-tiff";
import { TAG_ICC, TAG_IPTC, TAG_PHOTOSHOP, TAG_XMP } from "../exif-tags";
import { parseIrb } from "../payload-parsers";
import { emptyScan, type ContainerScan } from "./types";

export function scanTiffFile(b: Uint8Array): ContainerScan {
  const scan = emptyScan("tiff", ["exif", "gps", "xmp", "iptc", "icc", "c2pa", "thumbnail", "makernote", "other"]);
  const t = parseTiff(b);
  if (!t) {
    scan.warnings.push("TIFF structure could not be parsed.");
    return scan;
  }
  // In a TIFF file, IFD0 is the main image; EXIF/GPS sub-IFDs hang off it.
  scan.exif.push(b);
  const get = (tag: number) => t.ifd0.find((e) => e.tag === tag);
  const w = get(0x0100);
  const h = get(0x0101);
  if (w) scan.width = readNumber(w, t.little);
  if (h) scan.height = readNumber(h, t.little);
  const extra = get(0x0152);
  const spp = get(0x0115);
  scan.hasAlpha = !!extra || (spp ? readNumber(spp, t.little) === 4 || readNumber(spp, t.little) === 2 : false);
  const xmp = get(TAG_XMP);
  if (xmp) scan.xmp.push(decodeUtf8(xmp.raw));
  const iptc = get(TAG_IPTC);
  if (iptc) scan.iptc.push(iptc.raw);
  const ps = get(TAG_PHOTOSHOP);
  if (ps) for (const r of parseIrb(ps.raw)) if (r.id === 0x0404) scan.iptc.push(r.data);
  const icc = get(TAG_ICC);
  if (icc) scan.icc = icc.raw;
  if (t.ifd1.length) {
    scan.frameCount = 2; // at least two pages / sub-files
    scan.warnings.push("This TIFF contains more than one image (page or thumbnail). Only the first image is exported.");
  }
  const j = indexOfBytes(b, bytesOf("jumb"));
  if (j >= 0 && indexOfBytes(b, bytesOf("c2pa"), j, j + 4096) >= 0) scan.c2pa.push(b.subarray(j, Math.min(b.length, j + 65536)));
  scan.warnings.push(...t.warnings);
  scan.elements = [{ id: "tiff", label: "TIFF image file directory structure", kind: "structure", start: 0, end: b.length }];
  scan.complete = true;
  return scan;
}

export function scanBmp(b: Uint8Array): ContainerScan {
  // BMP has no EXIF/XMP/IPTC fields; the only embedded extra is an ICC profile (V5 header).
  const scan = emptyScan("bmp", ["icc"]);
  const dib = u32le(b, 14);
  scan.width = Math.abs(u32le(b, 18) | 0);
  scan.height = Math.abs(u32le(b, 22) | 0);
  const bpp = b[28] | (b[29] << 8);
  scan.hasAlpha = bpp === 32 ? "unknown" : false;
  if (dib >= 124 && b.length >= 14 + 124) {
    const csType = ascii(b, 14 + 56, 4);
    if (csType === "DEBM" || csType === "MBED") {
      const off = 14 + u32le(b, 14 + 112);
      const size = u32le(b, 14 + 116);
      if (off + size <= b.length) {
        scan.icc = b.subarray(off, off + size);
        scan.elements.push({ id: "icc", label: "Embedded ICC profile", kind: "icc", start: off, end: off + size });
      }
    }
  }
  scan.elements.unshift({ id: "bmp", label: "Bitmap header and pixels", kind: "image", start: 0, end: b.length });
  scan.complete = true;
  return scan;
}
