/**
 * HEIC/HEIF and AVIF (ISO base media file format) metadata scanner.
 *
 * Metadata items (Exif, XMP) are located via the `meta` box (iinf + iloc).
 * Browsers cannot write HEIC, and safely removing items from an ISOBMFF file
 * requires rewriting item location tables, so these formats are cleaned by
 * decoding and re-encoding the pixels instead (reported to the user).
 */
import { ascii, bytesOf, decodeUtf8, indexOfBytes, u16be, u32be } from "../../utils/bytes";
import { stripExifHeader } from "../exif-tiff";
import { emptyScan, type ContainerScan, type RawElement } from "./types";

export const C2PA_UUID = new Uint8Array([0xd8, 0xfe, 0xc3, 0xd6, 0x1b, 0x0e, 0x48, 0x3c, 0x92, 0x97, 0x58, 0x28, 0x87, 0x7e, 0xc4, 0x81]);

export interface Box {
  type: string;
  start: number;
  dataStart: number;
  end: number;
}

export function* boxes(b: Uint8Array, start: number, end: number): Generator<Box> {
  let o = start;
  let guard = 0;
  while (o + 8 <= end && guard++ < 10000) {
    let size = u32be(b, o);
    const type = ascii(b, o + 4, 4);
    let header = 8;
    if (size === 1) {
      if (o + 16 > end) return;
      size = u32be(b, o + 8) * 2 ** 32 + u32be(b, o + 12);
      header = 16;
    } else if (size === 0) size = end - o;
    if (size < header || o + size > end) return;
    yield { type, start: o, dataStart: o + header, end: o + size };
    o += size;
  }
}

function readUint(b: Uint8Array, o: number, size: number): number {
  if (size === 0) return 0;
  if (size === 1) return b[o];
  if (size === 2) return u16be(b, o);
  if (size === 4) return u32be(b, o);
  if (size === 8) return u32be(b, o) * 2 ** 32 + u32be(b, o + 4);
  return 0;
}

interface ItemInfo {
  id: number;
  type: string;
  contentType?: string;
}

function parseIinf(b: Uint8Array, box: Box): ItemInfo[] {
  const version = b[box.dataStart];
  let o = box.dataStart + 4;
  const count = version === 0 ? u16be(b, o) : u32be(b, o);
  o += version === 0 ? 2 : 4;
  const items: ItemInfo[] = [];
  for (const infe of boxes(b, o, box.end)) {
    if (infe.type !== "infe" || items.length > count) continue;
    const v = b[infe.dataStart];
    let p = infe.dataStart + 4;
    if (v < 2) continue;
    const id = v === 2 ? u16be(b, p) : u32be(b, p);
    p += v === 2 ? 2 : 4;
    p += 2; // protection index
    const type = ascii(b, p, 4);
    p += 4;
    let contentType: string | undefined;
    const nameEnd = b.indexOf(0, p);
    if (type === "mime" && nameEnd >= 0 && nameEnd < infe.end) {
      const ctEnd = b.indexOf(0, nameEnd + 1);
      contentType = ascii(b, nameEnd + 1, (ctEnd < 0 || ctEnd > infe.end ? infe.end : ctEnd) - nameEnd - 1);
    }
    items.push({ id, type, contentType });
  }
  return items;
}

function parseIloc(b: Uint8Array, box: Box): Map<number, { offset: number; length: number }[]> {
  const out = new Map<number, { offset: number; length: number }[]>();
  const version = b[box.dataStart];
  let o = box.dataStart + 4;
  const s1 = b[o];
  const s2 = b[o + 1];
  const offsetSize = s1 >> 4;
  const lengthSize = s1 & 15;
  const baseOffsetSize = s2 >> 4;
  const indexSize = version === 1 || version === 2 ? s2 & 15 : 0;
  o += 2;
  const count = version < 2 ? u16be(b, o) : u32be(b, o);
  o += version < 2 ? 2 : 4;
  for (let i = 0; i < count && o < box.end; i++) {
    const id = version < 2 ? u16be(b, o) : u32be(b, o);
    o += version < 2 ? 2 : 4;
    let method = 0;
    if (version === 1 || version === 2) {
      method = u16be(b, o) & 15;
      o += 2;
    }
    o += 2; // data reference index
    const base = readUint(b, o, baseOffsetSize);
    o += baseOffsetSize;
    const extents = u16be(b, o);
    o += 2;
    const list: { offset: number; length: number }[] = [];
    for (let e = 0; e < extents; e++) {
      o += indexSize;
      const off = readUint(b, o, offsetSize);
      o += offsetSize;
      const len = readUint(b, o, lengthSize);
      o += lengthSize;
      if (method === 0) list.push({ offset: base + off, length: len });
    }
    out.set(id, list);
  }
  return out;
}

export function scanIsobmff(b: Uint8Array, format: "heic" | "avif"): ContainerScan {
  const scan = emptyScan(format, ["exif", "gps", "xmp", "icc", "c2pa", "other"]);
  const els: RawElement[] = [];
  let items: ItemInfo[] = [];
  let locations = new Map<number, { offset: number; length: number }[]>();
  let i = 0;
  for (const box of boxes(b, 0, b.length)) {
    const id = `box${i++}`;
    let kind: RawElement["kind"] = "structure";
    let label = `${box.type} box`;
    if (box.type === "meta") {
      label = "meta box (item metadata)";
      for (const child of boxes(b, box.dataStart + 4, box.end)) {
        if (child.type === "iinf") items = parseIinf(b, child);
        else if (child.type === "iloc") locations = parseIloc(b, child);
        else if (child.type === "iprp") {
          // Look for colour profiles: iprp > ipco > colr ('prof' or 'rICC')
          for (const ipco of boxes(b, child.dataStart, child.end)) {
            if (ipco.type !== "ipco") continue;
            for (const prop of boxes(b, ipco.dataStart, ipco.end)) {
              if (prop.type === "colr") {
                const ct = ascii(b, prop.dataStart, 4);
                if (ct === "prof" || ct === "rICC") scan.icc = b.subarray(prop.dataStart + 4, prop.end);
              } else if (prop.type === "ispe" && !scan.width) {
                scan.width = u32be(b, prop.dataStart + 4);
                scan.height = u32be(b, prop.dataStart + 8);
              } else if (prop.type === "auxC") {
                const urn = ascii(b, prop.dataStart + 4, Math.min(80, prop.end - prop.dataStart - 4));
                if (urn.includes("alpha")) scan.hasAlpha = true;
              }
            }
          }
        }
      }
    } else if (box.type === "mdat") {
      kind = "image";
      label = "mdat media data";
    } else if (box.type === "moov") {
      scan.animated = true;
      label = "moov image sequence";
    } else if (box.type === "uuid") {
      const isC2pa = indexOfBytes(b, C2PA_UUID, box.dataStart, box.dataStart + 16) === box.dataStart;
      kind = isC2pa ? "c2pa" : "other";
      label = isC2pa ? "uuid box (C2PA Content Credentials)" : "uuid box (vendor data)";
      if (isC2pa) scan.c2pa.push(b.subarray(box.dataStart, box.end));
    } else if (box.type !== "ftyp" && box.type !== "free" && box.type !== "skip") {
      kind = "other";
    }
    els.push({ id, label, kind, start: box.start, end: box.end });
  }
  if (scan.hasAlpha === "unknown") scan.hasAlpha = false;

  for (const item of items) {
    const ext = locations.get(item.id);
    if (!ext || !ext.length) continue;
    const { offset, length } = ext[0];
    if (offset + length > b.length || length <= 0) continue;
    const data = b.subarray(offset, offset + length);
    if (item.type === "Exif") {
      // 4-byte offset to TIFF header, then (optionally) "Exif\0\0"
      const skip = data.length >= 4 ? u32be(data, 0) : 0;
      scan.exif.push(stripExifHeader(data.subarray(Math.min(data.length, 4 + skip))));
      els.push({ id: `item${item.id}`, label: "Exif item", kind: "exif", start: offset, end: offset + length });
    } else if (item.type === "mime" && /xml|xmp|rdf/i.test(item.contentType ?? "")) {
      scan.xmp.push(decodeUtf8(data));
      els.push({ id: `item${item.id}`, label: "XMP item", kind: "xmp", start: offset, end: offset + length });
    }
  }
  // Fallback C2PA detection for manifests stored as items / JUMBF.
  if (!scan.c2pa.length) {
    const j = indexOfBytes(b, bytesOf("jumb"));
    if (j >= 0 && indexOfBytes(b, bytesOf("c2pa"), j, j + 4096) >= 0) {
      scan.c2pa.push(b.subarray(j, Math.min(b.length, j + 65536)));
      scan.warnings.push("C2PA data located by signature search.");
    }
  }
  scan.elements = els;
  scan.complete = els.length > 0;
  return scan;
}
