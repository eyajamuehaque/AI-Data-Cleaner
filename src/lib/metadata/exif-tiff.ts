/**
 * Minimal, defensive TIFF/EXIF structure parser and rebuilder.
 *
 * Used for:
 *  - Reading EXIF blocks inside JPEG (APP1), PNG (eXIf), WebP (EXIF) and TIFF files.
 *  - Rebuilding an EXIF block that keeps only the tags the user chose to keep.
 *
 * The rebuild always drops the IFD1 thumbnail (it can contain an un-cropped
 * copy of the original photo) and the MakerNote (proprietary, contains
 * internal offsets that cannot be safely relocated, often serial numbers).
 */
import {
  exifTagInfo,
  GPS_TAGS,
  TAG_EXIF_IFD,
  TAG_GPS_IFD,
  TAG_INTEROP_IFD,
  TAG_MAKERNOTE,
  TAG_ORIENTATION,
  type ExifTagCategory,
} from "./exif-tags";

export const TYPE_SIZES: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  6: 1, // SBYTE
  7: 1, // UNDEFINED
  8: 2, // SSHORT
  9: 4, // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
  13: 4, // IFD
};

export interface IfdEntry {
  tag: number;
  type: number;
  count: number;
  /** Raw value bytes in the original byte order (length = typeSize * count). */
  raw: Uint8Array;
}

export interface ParsedTiff {
  little: boolean;
  ifd0: IfdEntry[];
  exif: IfdEntry[];
  gps: IfdEntry[];
  interop: IfdEntry[];
  /** Thumbnail IFD (IFD1) entries, if present. */
  ifd1: IfdEntry[];
  thumbnailBytes: number;
  warnings: string[];
}

const MAX_ENTRIES = 1000;

class Reader {
  constructor(
    private b: Uint8Array,
    public little: boolean,
  ) {}
  u16(o: number): number {
    const b = this.b;
    return this.little ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1];
  }
  u32(o: number): number {
    const b = this.b;
    return this.little
      ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + ((b[o + 3] << 24) >>> 0)
      : ((b[o] << 24) >>> 0) + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]);
  }
}

/** Returns null when the bytes are not a valid TIFF header. */
export function parseTiff(tiff: Uint8Array): ParsedTiff | null {
  if (tiff.length < 8) return null;
  let little: boolean;
  if (tiff[0] === 0x49 && tiff[1] === 0x49) little = true;
  else if (tiff[0] === 0x4d && tiff[1] === 0x4d) little = false;
  else return null;
  const r = new Reader(tiff, little);
  if (r.u16(2) !== 42) return null;

  const warnings: string[] = [];
  const visited = new Set<number>();

  const readIfd = (offset: number): { entries: IfdEntry[]; next: number } => {
    if (offset < 8 || offset + 2 > tiff.length || visited.has(offset)) {
      if (offset !== 0) warnings.push("Invalid or circular IFD offset ignored.");
      return { entries: [], next: 0 };
    }
    visited.add(offset);
    const n = r.u16(offset);
    if (n > MAX_ENTRIES || offset + 2 + n * 12 > tiff.length) {
      warnings.push("Truncated IFD ignored.");
      return { entries: [], next: 0 };
    }
    const entries: IfdEntry[] = [];
    for (let i = 0; i < n; i++) {
      const e = offset + 2 + i * 12;
      const tag = r.u16(e);
      const type = r.u16(e + 2);
      const count = r.u32(e + 4);
      const size = (TYPE_SIZES[type] ?? 0) * count;
      if (!TYPE_SIZES[type] || size > tiff.length) {
        warnings.push(`Malformed EXIF entry 0x${tag.toString(16)} skipped.`);
        continue;
      }
      let raw: Uint8Array;
      if (size <= 4) raw = tiff.slice(e + 8, e + 8 + size);
      else {
        const vo = r.u32(e + 8);
        if (vo + size > tiff.length) {
          warnings.push(`EXIF entry 0x${tag.toString(16)} points outside the block and was skipped.`);
          continue;
        }
        raw = tiff.slice(vo, vo + size);
      }
      entries.push({ tag, type, count, raw });
    }
    const nextPos = offset + 2 + n * 12;
    const next = nextPos + 4 <= tiff.length ? r.u32(nextPos) : 0;
    return { entries, next };
  };

  const pointer = (entries: IfdEntry[], tag: number): number | null => {
    const e = entries.find((x) => x.tag === tag);
    if (!e || e.raw.length < 4) return null;
    return new Reader(e.raw, little).u32(0);
  };

  const first = readIfd(r.u32(4));
  const ifd0 = first.entries;
  const exifOff = pointer(ifd0, TAG_EXIF_IFD);
  const gpsOff = pointer(ifd0, TAG_GPS_IFD);
  const exif = exifOff ? readIfd(exifOff).entries : [];
  const gps = gpsOff ? readIfd(gpsOff).entries : [];
  const interopOff = pointer(exif, TAG_INTEROP_IFD);
  const interop = interopOff ? readIfd(interopOff).entries : [];
  const ifd1 = first.next ? readIfd(first.next).entries : [];
  let thumbnailBytes = 0;
  const thumbLen = ifd1.find((e) => e.tag === 0x0202);
  if (thumbLen) thumbnailBytes = readNumber(thumbLen, little, 0);

  return { little, ifd0, exif, gps, interop, ifd1, thumbnailBytes, warnings };
}

export function readNumber(e: IfdEntry, little: boolean, index = 0): number {
  const r = new Reader(e.raw, little);
  const size = TYPE_SIZES[e.type];
  const o = index * size;
  switch (e.type) {
    case 1:
    case 7:
      return e.raw[o];
    case 6:
      return (e.raw[o] << 24) >> 24;
    case 3:
      return r.u16(o);
    case 8:
      return (r.u16(o) << 16) >> 16;
    case 4:
    case 13:
      return r.u32(o);
    case 9:
      return r.u32(o) | 0;
    case 5: {
      const d = r.u32(o + 4);
      return d ? r.u32(o) / d : 0;
    }
    case 10: {
      const d = r.u32(o + 4) | 0;
      return d ? (r.u32(o) | 0) / d : 0;
    }
    case 11:
      return new DataView(e.raw.buffer, e.raw.byteOffset).getFloat32(o, little);
    case 12:
      return new DataView(e.raw.buffer, e.raw.byteOffset).getFloat64(o, little);
    default:
      return 0;
  }
}

function trimNull(s: string): string {
  const i = s.indexOf("\0");
  return (i >= 0 ? s.slice(0, i) : s).trim();
}

/** Human readable value for display. Long binary values are summarised. */
export function formatEntryValue(e: IfdEntry, little: boolean): string {
  if (e.type === 2) {
    return trimNull(new TextDecoder("utf-8", { fatal: false }).decode(e.raw));
  }
  // Windows XP* tags are UTF-16LE encoded BYTE arrays
  if (e.tag >= 0x9c9b && e.tag <= 0x9c9f) {
    return trimNull(new TextDecoder("utf-16le").decode(e.raw));
  }
  if (e.tag === 0x9286 && e.raw.length >= 8) {
    // UserComment: 8 byte charset prefix
    const prefix = String.fromCharCode(...e.raw.subarray(0, 8));
    const body = e.raw.subarray(8);
    if (prefix.startsWith("UNICODE")) return trimNull(new TextDecoder(little ? "utf-16le" : "utf-16be").decode(body));
    return trimNull(new TextDecoder("utf-8", { fatal: false }).decode(body));
  }
  if (e.tag === 0x9000 || e.tag === 0xa000) {
    return String.fromCharCode(...e.raw.subarray(0, 4));
  }
  if (e.type === 7 || e.type === 1 || e.type === 6) {
    if (e.raw.length > 16) return `${e.raw.length} bytes of binary data`;
    return Array.from(e.raw).join(" ");
  }
  const n = Math.min(e.count, 8);
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const v = readNumber(e, little, i);
    if (e.tag === 0x829a && v > 0 && v < 1) parts.push(`1/${Math.round(1 / v)} s`);
    else if (e.tag === 0x829d) parts.push(`f/${round(v)}`);
    else if (e.tag === 0x920a) parts.push(`${round(v)} mm`);
    else parts.push(String(round(v)));
  }
  if (e.count > n) parts.push("…");
  if (e.tag === TAG_ORIENTATION) return orientationLabel(parts.length ? Number(parts[0]) : 1);
  return parts.join(", ");
}

function round(v: number): number {
  return Math.round(v * 10000) / 10000;
}

export function orientationLabel(v: number): string {
  const labels: Record<number, string> = {
    1: "Normal",
    2: "Mirrored horizontally",
    3: "Rotated 180°",
    4: "Mirrored vertically",
    5: "Mirrored, rotated 90° CCW",
    6: "Rotated 90° CW",
    7: "Mirrored, rotated 90° CW",
    8: "Rotated 90° CCW",
  };
  return `${labels[v] ?? "Unknown"} (${v})`;
}

export function getOrientation(t: ParsedTiff): number | undefined {
  const e = t.ifd0.find((x) => x.tag === TAG_ORIENTATION);
  return e ? readNumber(e, t.little) : undefined;
}

/** Decimal GPS position, when complete coordinates exist. */
export function gpsPosition(t: ParsedTiff): { lat: number; lon: number; alt?: number } | null {
  const get = (tag: number) => t.gps.find((e) => e.tag === tag);
  const lat = get(0x0002);
  const lon = get(0x0004);
  if (!lat || !lon || lat.count < 3 || lon.count < 3 || lat.type !== 5 || lon.type !== 5) return null;
  const dms = (e: IfdEntry) => readNumber(e, t.little, 0) + readNumber(e, t.little, 1) / 60 + readNumber(e, t.little, 2) / 3600;
  const ref = (tag: number) => {
    const e = get(tag);
    return e ? String.fromCharCode(e.raw[0]) : "";
  };
  let la = dms(lat);
  let lo = dms(lon);
  if (ref(0x0001) === "S") la = -la;
  if (ref(0x0003) === "W") lo = -lo;
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
  const altE = get(0x0006);
  let alt: number | undefined = altE ? readNumber(altE, t.little) : undefined;
  const altRef = get(0x0005);
  if (alt !== undefined && altRef && altRef.raw[0] === 1) alt = -alt;
  return { lat: la, lon: lo, alt };
}

export function gpsTagLabel(tag: number): string {
  return GPS_TAGS[tag] ?? `GPS Tag 0x${tag.toString(16)}`;
}

/** Which "advanced clean" categories should be removed from EXIF. */
export interface ExifRemoval {
  gps: boolean;
  camera: boolean;
  software: boolean;
  creation: boolean;
  personal: boolean;
  /** Everything else except orientation. */
  technical: boolean;
}

/** Tags never carried into a rebuilt EXIF block. */
const ALWAYS_DROP = new Set<number>([
  TAG_EXIF_IFD,
  TAG_GPS_IFD,
  TAG_INTEROP_IFD,
  TAG_MAKERNOTE,
  0x014a, // SubIFDs
  0x0201, // JPEGInterchangeFormat (thumbnail)
  0x0202,
  0x02bc, // XMP packet inside EXIF (not standard)
  0x83bb, // IPTC inside EXIF
  0x8649, // Photoshop resources
  0x8773, // ICC inside EXIF
  0xc4a5, // PrintIM
  0xea1c, // Microsoft padding
  0xea1d, // Microsoft offset schema
]);

function keepEntry(tag: number, removal: ExifRemoval): boolean {
  if (ALWAYS_DROP.has(tag)) return false;
  if (tag === TAG_ORIENTATION) return true; // needed to display the image upright
  const cat: ExifTagCategory = exifTagInfo(tag).category;
  switch (cat) {
    case "camera":
      return !removal.camera;
    case "software":
      return !removal.software;
    case "creation":
      return !removal.creation;
    case "personal":
      return !removal.personal;
    default:
      return !removal.technical;
  }
}

export interface RebuildResult {
  /** New TIFF block, or null when nothing worth keeping remains. */
  tiff: Uint8Array | null;
  keptTags: number;
  droppedTags: number;
  onlyOrientation: boolean;
}

/**
 * Rebuild a compact TIFF/EXIF block keeping only the tags allowed by `removal`.
 * Orientation is always kept (when ≠ 1) so the image keeps displaying upright
 * without re-encoding the pixels.
 */
export function rebuildExif(t: ParsedTiff, removal: ExifRemoval): RebuildResult {
  const totalBefore = t.ifd0.length + t.exif.length + t.gps.length + t.interop.length + t.ifd1.length;
  const ifd0 = t.ifd0.filter((e) => keepEntry(e.tag, removal));
  // Orientation 1 (normal) carries no information — drop it.
  const orient = ifd0.find((e) => e.tag === TAG_ORIENTATION);
  if (orient && readNumber(orient, t.little) === 1) ifd0.splice(ifd0.indexOf(orient), 1);
  const exif = t.exif.filter((e) => keepEntry(e.tag, removal));
  const gps = removal.gps ? [] : t.gps.slice();
  // Interop only describes the EXIF block; keep it only if EXIF data stays.
  const meaningfulExif = exif.filter((e) => exifTagInfo(e.tag).category !== "technical");
  const interop = meaningfulExif.length && !removal.technical ? t.interop.slice() : [];

  const hasMeaningful = (entries: IfdEntry[]) => entries.length > 0;
  const keptTags = ifd0.length + exif.length + gps.length + interop.length;
  const onlyOrientation = ifd0.length === 1 && ifd0[0].tag === TAG_ORIENTATION && keptTags === 1;

  if (!hasMeaningful(ifd0) && !hasMeaningful(exif) && !hasMeaningful(gps)) {
    return { tiff: null, keptTags: 0, droppedTags: totalBefore, onlyOrientation: false };
  }

  const little = t.little;
  const ptr = (tag: number): IfdEntry => ({ tag, type: 4, count: 1, raw: new Uint8Array(4) });
  const exifFinal = exif.length ? [...exif] : [];
  if (exifFinal.length && interop.length) exifFinal.push(ptr(TAG_INTEROP_IFD));
  const ifd0Final = [...ifd0];
  if (exifFinal.length) ifd0Final.push(ptr(TAG_EXIF_IFD));
  if (gps.length) ifd0Final.push(ptr(TAG_GPS_IFD));

  const sortIfd = (a: IfdEntry[]) => a.sort((x, y) => x.tag - y.tag);
  sortIfd(ifd0Final);
  sortIfd(exifFinal);
  sortIfd(gps);
  sortIfd(interop);

  const ifdSize = (entries: IfdEntry[]) => {
    let s = 2 + entries.length * 12 + 4;
    for (const e of entries) if (e.raw.length > 4) s += e.raw.length + (e.raw.length & 1);
    return s;
  };

  const o0 = 8;
  const oExif = o0 + ifdSize(ifd0Final);
  const oInterop = oExif + (exifFinal.length ? ifdSize(exifFinal) : 0);
  const oGps = oInterop + (exifFinal.length && interop.length ? ifdSize(interop) : 0);
  const total = oGps + (gps.length ? ifdSize(gps) : 0);

  const out = new Uint8Array(total);
  const w16 = (o: number, v: number) => {
    if (little) {
      out[o] = v & 0xff;
      out[o + 1] = (v >> 8) & 0xff;
    } else {
      out[o] = (v >> 8) & 0xff;
      out[o + 1] = v & 0xff;
    }
  };
  const w32 = (o: number, v: number) => {
    if (little) {
      out[o] = v & 0xff;
      out[o + 1] = (v >>> 8) & 0xff;
      out[o + 2] = (v >>> 16) & 0xff;
      out[o + 3] = (v >>> 24) & 0xff;
    } else {
      out[o] = (v >>> 24) & 0xff;
      out[o + 1] = (v >>> 16) & 0xff;
      out[o + 2] = (v >>> 8) & 0xff;
      out[o + 3] = v & 0xff;
    }
  };

  const setPtr = (entries: IfdEntry[], tag: number, value: number) => {
    const e = entries.find((x) => x.tag === tag && x.type === 4 && x.count === 1);
    if (!e) return;
    const tmp = new Uint8Array(4);
    if (little) {
      tmp[0] = value & 0xff;
      tmp[1] = (value >>> 8) & 0xff;
      tmp[2] = (value >>> 16) & 0xff;
      tmp[3] = (value >>> 24) & 0xff;
    } else {
      tmp[0] = (value >>> 24) & 0xff;
      tmp[1] = (value >>> 16) & 0xff;
      tmp[2] = (value >>> 8) & 0xff;
      tmp[3] = value & 0xff;
    }
    e.raw = tmp;
  };
  setPtr(ifd0Final, TAG_EXIF_IFD, oExif);
  setPtr(ifd0Final, TAG_GPS_IFD, oGps);
  setPtr(exifFinal, TAG_INTEROP_IFD, oInterop);

  const writeIfd = (offset: number, entries: IfdEntry[]) => {
    w16(offset, entries.length);
    let data = offset + 2 + entries.length * 12 + 4;
    entries.forEach((e, i) => {
      const p = offset + 2 + i * 12;
      w16(p, e.tag);
      w16(p + 2, e.type);
      w32(p + 4, e.count);
      if (e.raw.length <= 4) out.set(e.raw, p + 8);
      else {
        w32(p + 8, data);
        out.set(e.raw, data);
        data += e.raw.length + (e.raw.length & 1);
      }
    });
    w32(offset + 2 + entries.length * 12, 0); // no next IFD (thumbnail dropped)
  };

  out[0] = little ? 0x49 : 0x4d;
  out[1] = out[0];
  w16(2, 42);
  w32(4, o0);
  writeIfd(o0, ifd0Final);
  if (exifFinal.length) writeIfd(oExif, exifFinal);
  if (exifFinal.length && interop.length) writeIfd(oInterop, interop);
  if (gps.length) writeIfd(oGps, gps);

  return { tiff: out, keptTags, droppedTags: totalBefore - keptTags, onlyOrientation };
}

/** EXIF payload helpers ("Exif\0\0" prefix used by JPEG and sometimes WebP). */
export const EXIF_HEADER = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]);

export function stripExifHeader(b: Uint8Array): Uint8Array {
  if (b.length >= 6 && b[0] === 0x45 && b[1] === 0x78 && b[2] === 0x69 && b[3] === 0x66 && b[4] === 0 && b[5] === 0) {
    return b.subarray(6);
  }
  return b;
}
