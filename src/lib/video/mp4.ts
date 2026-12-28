/** MP4, MOV, M4V and 3GP (ISO base media / QuickTime) metadata cleaner. */
import type { VideoOptions, VideoReport } from "@/types/video";
import { ascii, bytesOf, decodeUtf8, indexOfBytes, u16be, u32be } from "../utils/bytes";
import { C2PA_UUID, boxes, type Box } from "../metadata/containers/isobmff";
import { BlobReader, DAMAGED, FieldList, formatDate, formatIso6709, type Analysis, type Patch } from "./shared";

const FREE = bytesOf("free");
const MAX_MOOV = 512 * 1024 * 1024;
const XMP_UUID = new Uint8Array([0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac]);
/** Tells players that the video is spherical (360°). */
const SPHERICAL_UUID = new Uint8Array([0xff, 0xcc, 0x82, 0x63, 0xf8, 0x55, 0x4a, 0x93, 0x88, 0x14, 0x58, 0x7a, 0x02, 0x52, 0x1f, 0xdd]);

/** Top-level boxes needed for playback. Any other box is descriptive or vendor data. */
const PLAYBACK = new Set(["ftyp", "moov", "mdat", "moof", "mfra", "sidx", "ssix", "styp", "pdin", "imda"]);
const PADDING = new Set(["free", "skip", "wide"]);
const DATA_HANDLERS = new Set(["meta", "tmcd", "camm", "gpmd"]);
const TEXT_HANDLERS = new Set(["text", "sbtl", "subt", "clcp"]);

const isUuid = (b: Uint8Array, box: Box, uuid: Uint8Array) => indexOfBytes(b, uuid, box.dataStart, box.dataStart + 16) === box.dataStart;
const u64 = (b: Uint8Array, o: number) => u32be(b, o) * 2 ** 32 + u32be(b, o + 4);

function children(b: Uint8Array, box: Box): Box[] {
  const list = [...boxes(b, box.dataStart, box.end)];
  const last = list.at(-1)?.end ?? box.dataStart;
  if (box.end - last >= 8) throw new Error(DAMAGED);
  return list;
}

interface Track {
  box: Box;
  id: number;
  handler: string;
  name: string;
  ranges: [number, number][];
  selfContained: boolean;
}

export async function analyzeMp4(blob: Blob, options: VideoOptions): Promise<Analysis> {
  const r = new BlobReader(blob);
  const list = new FieldList();
  const patches: Patch[] = [];
  const warnings: string[] = [];
  const mdats: [number, number][] = [];
  const moovs: { b: Uint8Array; base: number }[] = [];
  let brand = "qt  ";
  let fragmented = false;
  let end = r.size;

  /** Turn a box into empty padding, keeping its size field. */
  const blank = (start: number, header: number, stop: number, first8: Uint8Array, sizeField: Uint8Array) => {
    const head = new Uint8Array(header);
    head.set(first8.subarray(0, 4));
    head.set(FREE, 4);
    head.set(sizeField, 8);
    patches.push({ start, end: stop, head });
  };

  for (let o = 0; o < r.size; ) {
    const h = (await r.read(o, 32)).slice();
    const type = ascii(h, 4, 4);
    let size = h.length >= 8 ? u32be(h, 0) : -1;
    let header = 8;
    if (size === 1 && h.length >= 16) {
      size = u64(h, 8);
      header = 16;
    } else if (size === 0) size = r.size - o;
    const valid = /^[\x20-\x7e\xa9]{4}$/.test(type) && size >= header && o + size <= r.size;
    if (!valid) {
      // Cameras append private data after the video; anything else is a broken file.
      if (!moovs.length || (!mdats.length && !fragmented) || PLAYBACK.has(type)) throw new Error(DAMAGED);
      if (await r.hasData(o, r.size)) list.add("Data after the video", `${r.size - o} bytes`, "technical");
      end = o;
      break;
    }
    const stop = o + size;
    const drop = () => blank(o, header, stop, h, h.subarray(8, header));
    if (type === "ftyp") brand = ascii(h, header, 4);
    else if (type === "mdat" || type === "imda") mdats.push([o + header, stop]);
    else if (type === "moof") fragmented = true;
    else if (type === "moov") {
      if (size > MAX_MOOV) throw new Error("This video's index is too large to process in a browser.");
      moovs.push({ b: new Uint8Array(await blob.slice(o, stop).arrayBuffer()), base: o });
    } else if (PADDING.has(type)) {
      if (await r.hasData(o + header, stop)) {
        list.add("Leftover data in unused space", `${size - header} bytes`, "technical");
        drop();
      }
    } else if (!PLAYBACK.has(type)) {
      const b = new Uint8Array(await blob.slice(o, Math.min(stop, o + (16 << 20))).arrayBuffer());
      const box: Box = { type, start: 0, dataStart: header, end: b.length };
      if (type === "uuid" && isUuid(b, box, XMP_UUID)) list.xmp(decodeUtf8(b.subarray(header + 16)), size);
      else if (type === "uuid" && isUuid(b, box, C2PA_UUID)) list.c2pa(decodeUtf8(b.subarray(header + 16)), size);
      else if (type === "meta") parseMeta(b, box, list);
      else list.add(`Vendor data (${type})`, `${size} bytes`, "technical");
      drop();
    }
    o = stop;
  }
  if (!moovs.length) throw new Error(DAMAGED);

  let durationSec: number | undefined;
  let width: number | undefined;
  let height: number | undefined;

  for (const { b, base } of moovs) {
    const drop = (box: Box) => blank(base + box.start, box.dataStart - box.start, base + box.end, b.subarray(box.start), b.subarray(box.start + 8, box.dataStart));
    const zero = (start: number, stop: number) => patches.push({ start: base + start, end: base + stop });
    const dates = (box: Box, what: string) => {
      const wide = b[box.dataStart] === 1;
      const n = wide ? 8 : 4;
      const p = box.dataStart + 4;
      const at = (i: number) => (wide ? u64(b, p + i * n) : u32be(b, p + i * n));
      [what, `${what} (modified)`].forEach((label, i) => {
        const secs = at(i);
        if (secs && (!i || secs !== at(0))) list.add(label, formatDate((secs - 2082844800) * 1000) ?? String(secs), "creation");
      });
      zero(p, p + 2 * n);
    };
    /** Handles the metadata boxes that may appear at any level of the index. */
    const common = (box: Box): boolean => {
      if (box.type === "udta") parseUdta(b, box, list);
      else if (box.type === "meta") parseMeta(b, box, list);
      else if (box.type === "uuid") {
        if (isUuid(b, box, SPHERICAL_UUID)) {
          list.add("360° video information", "Needed to display the video correctly", "technical", "keep");
          return true;
        }
        const payload = b.subarray(box.dataStart + 16, box.end);
        if (isUuid(b, box, XMP_UUID)) list.xmp(decodeUtf8(payload), box.end - box.start);
        else if (isUuid(b, box, C2PA_UUID)) list.c2pa(decodeUtf8(payload), box.end - box.start);
        else list.add("Vendor data (uuid)", `${box.end - box.start} bytes`, "technical");
      } else if (PADDING.has(box.type)) {
        if (!b.subarray(box.dataStart, box.end).some((v) => v !== 0)) return true;
        list.add("Leftover data in unused space", `${box.end - box.dataStart} bytes`, "technical");
      } else return false;
      drop(box);
      return true;
    };

    const top = children(b, { type: "moov", start: 0, dataStart: u32be(b, 0) === 1 ? 16 : 8, end: b.length });
    if (top.some((x) => x.type === "cmov")) throw new Error("Videos with a compressed index (old QuickTime files) are not supported.");

    const tracks = top.filter((x) => x.type === "trak").map((x) => readTrack(b, x));
    const dropped = tracks.filter((t) => {
      const text = TEXT_HANDLERS.has(t.handler);
      if (!text && !DATA_HANDLERS.has(t.handler)) return false;
      const label = text ? "Subtitle / text track" : t.handler === "tmcd" ? "Timecode track" : "Embedded data track";
      const value = t.name || (text ? "Text shown or stored during playback" : "Recorded alongside the video; may contain GPS or sensor data");
      const category = text || t.handler === "tmcd" ? "technical" : "location";
      if (text && !options.removeText) {
        list.add(label, value, category, "keep");
        warnings.push("This video has a subtitle or text track. Some drones store GPS positions there. Turn on “Also remove subtitles and chapters” to remove it.");
        return false;
      }
      if (fragmented || !t.selfContained) {
        list.add(label, value, category, "keep");
        warnings.push(`The ${label.toLowerCase()} can't be removed safely from this type of file, so it was kept.`);
        return false;
      }
      list.add(label, value, category);
      return true;
    });
    const gone = new Set(dropped);
    const goneIds = new Set(dropped.map((t) => t.id));
    const kept = tracks.filter((t) => !gone.has(t));
    if (dropped.length) {
      assertSeparate(dropped.flatMap((t) => t.ranges), kept.filter((t) => t.selfContained).flatMap((t) => t.ranges), mdats);
      for (const t of dropped) {
        drop(t.box);
        for (const [start, stop] of t.ranges) patches.push({ start, end: stop });
      }
    }

    for (const box of top) {
      if (box.type === "mvhd") {
        dates(box, "Date created");
        const wide = b[box.dataStart] === 1;
        const scale = u32be(b, box.dataStart + (wide ? 20 : 12));
        const ticks = wide ? u64(b, box.dataStart + 24) : u32be(b, box.dataStart + 16);
        if (scale && ticks) durationSec = ticks / scale;
      } else common(box);
    }

    for (const t of kept) {
      for (const box of children(b, t.box)) {
        if (box.type === "tkhd") {
          dates(box, "Track date");
          const w = u32be(b, box.end - 8) / 65536;
          const h = u32be(b, box.end - 4) / 65536;
          if (t.handler === "vide" && w && h && !width) [width, height] = [Math.round(w), Math.round(h)];
        } else if (box.type === "tref" && goneIds.size) {
          for (const ref of children(b, box)) {
            const ids: number[] = [];
            for (let p = ref.dataStart; p + 4 <= ref.end; p += 4) ids.push(u32be(b, p));
            if (ids.every((id) => goneIds.has(id))) drop(ref);
            else ids.forEach((id, i) => goneIds.has(id) && zero(ref.dataStart + i * 4, ref.dataStart + i * 4 + 4));
          }
        } else if (box.type === "mdia") {
          for (const m of children(b, box)) {
            if (m.type === "mdhd") dates(m, "Track date");
            else if (m.type === "hdlr") cleanHandler(b, m, list, zero);
            else if (m.type === "minf") {
              for (const x of children(b, m)) {
                if (x.type === "hdlr") cleanHandler(b, x, list, zero);
                else if (x.type === "stbl") {
                  for (const s of children(b, x)) if (s.type === "stsd") cleanSampleEntries(b, s, t.handler, list, zero);
                    else common(s);
                } else common(x);
              }
            } else common(m);
          }
        } else common(box);
      }
    }
  }

  const format = /^3g/.test(brand) ? "3GP" : brand === "qt  " ? "MOV" : /^M4V/.test(brand) ? "M4V" : "MP4";
  const report: VideoReport = {
    container: "mp4",
    formatLabel: format,
    mime: { MOV: "video/quicktime", "3GP": "video/3gpp", M4V: "video/x-m4v", MP4: "video/mp4" }[format],
    extension: format.toLowerCase(),
    fields: list.fields,
    aiDeclarations: [...list.ai],
    warnings: [...new Set(warnings)],
    durationSec,
    width,
    height,
  };
  return { report, patches, end };
}

/* ------------------------------------------------------------------ tracks */

function readTrack(b: Uint8Array, box: Box): Track {
  const track: Track = { box, id: 0, handler: "", name: "", ranges: [], selfContained: true };
  const tables = new Map<string, Box>();
  for (const x of children(b, box)) {
    if (x.type === "tkhd") track.id = u32be(b, x.dataStart + (b[x.dataStart] === 1 ? 20 : 12));
    if (x.type !== "mdia") continue;
    for (const m of children(b, x)) {
      if (m.type === "hdlr") {
        track.handler = ascii(b, m.dataStart + 8, 4);
        track.name = handlerName(b, m);
      }
      if (m.type !== "minf") continue;
      for (const n of children(b, m)) {
        if (n.type === "stbl") for (const s of children(b, n)) tables.set(s.type, s);
        if (n.type === "dinf") {
          for (const d of boxes(b, n.dataStart, n.end)) {
            if (d.type !== "dref") continue;
            for (const ref of boxes(b, d.dataStart + 8, d.end)) if (!(b[ref.dataStart + 3] & 1)) track.selfContained = false;
          }
        }
      }
    }
  }
  track.ranges = sampleRanges(b, tables);
  return track;
}

/** File ranges of a track's media data, one per chunk. */
function sampleRanges(b: Uint8Array, t: Map<string, Box>): [number, number][] {
  const co = t.get("stco") ?? t.get("co64");
  const sz = t.get("stsz") ?? t.get("stz2");
  const sc = t.get("stsc");
  if (!co || !sz || !sc) return [];
  const wide = co.type === "co64";
  const fits = (box: Box, header: number, count: number, bits: number) => {
    if (box.dataStart + header + Math.ceil((count * bits) / 8) > box.end) throw new Error(DAMAGED);
  };
  const chunks = u32be(b, co.dataStart + 4);
  fits(co, 8, chunks, wide ? 64 : 32);
  const runs = u32be(b, sc.dataStart + 4);
  fits(sc, 8, runs, 96);
  const samples = u32be(b, sz.dataStart + 8);
  const p = sz.dataStart + 12;
  let sizeOf: (i: number) => number;
  if (sz.type === "stsz") {
    const fixed = u32be(b, sz.dataStart + 4);
    if (!fixed) fits(sz, 12, samples, 32);
    sizeOf = fixed ? () => fixed : (i) => u32be(b, p + i * 4);
  } else {
    const bits = b[sz.dataStart + 7];
    fits(sz, 12, samples, bits);
    sizeOf = bits === 16 ? (i) => u16be(b, p + i * 2) : bits === 8 ? (i) => b[p + i] : (i) => (i % 2 ? b[p + (i >> 1)] & 15 : b[p + (i >> 1)] >> 4);
  }
  const out: [number, number][] = [];
  let sample = 0;
  let run = 0;
  for (let c = 0; c < chunks && sample < samples; c++) {
    while (run + 1 < runs && u32be(b, sc.dataStart + 8 + (run + 1) * 12) <= c + 1) run++;
    const per = runs ? u32be(b, sc.dataStart + 12 + run * 12) : 0;
    const start = wide ? u64(b, co.dataStart + 8 + c * 8) : u32be(b, co.dataStart + 8 + c * 4);
    let length = 0;
    for (let i = 0; i < per && sample < samples; i++) length += sizeOf(sample++);
    if (length) out.push([start, start + length]);
  }
  return out;
}

/** Refuse to erase data unless it is inside the media area and not used by a track we keep. */
function assertSeparate(erase: [number, number][], keep: [number, number][], mdats: [number, number][]) {
  if (erase.some(([s, e]) => !mdats.some(([ms, me]) => s >= ms && e <= me))) throw new Error(DAMAGED);
  const all = [...erase.map((r) => ({ r, erase: true })), ...keep.map((r) => ({ r, erase: false }))].sort((a, z) => a.r[0] - z.r[0]);
  let eraseEnd = 0;
  let keepEnd = 0;
  for (const { r, erase: isErase } of all) {
    if (r[0] < (isErase ? keepEnd : eraseEnd)) throw new Error("The embedded data in this video overlaps the picture or sound, so it can't be removed safely.");
    if (isErase) eraseEnd = Math.max(eraseEnd, r[1]);
    else keepEnd = Math.max(keepEnd, r[1]);
  }
}

type Zero = (start: number, stop: number) => void;

/** Handler name: Pascal string in QuickTime, null-terminated in MP4. */
function handlerName(b: Uint8Array, box: Box): string {
  const raw = b.subarray(box.dataStart + 24, box.end);
  const text = raw.length && raw[0] === raw.length - 1 ? raw.subarray(1) : raw;
  return decodeUtf8(text).replace(/[\0-\x1f]/g, "").trim();
}

function cleanHandler(b: Uint8Array, box: Box, list: FieldList, zero: Zero) {
  const maker = ascii(b, box.dataStart + 12, 4).replace(/\0/g, "").trim();
  if (box.end < box.dataStart + 24) return;
  list.add("Track name", handlerName(b, box), "software");
  if (maker) list.add("Component maker", maker, "software");
  zero(box.dataStart + 12, box.end);
}

function cleanSampleEntries(b: Uint8Array, stsd: Box, handler: string, list: FieldList, zero: Zero) {
  if (handler !== "vide" && handler !== "soun") return;
  for (const e of boxes(b, stsd.dataStart + 8, stsd.end)) {
    // Both layouts: 8 bytes common fields, version, revision, then the vendor code.
    const vendor = e.dataStart + 12;
    if (vendor + 4 > e.end) continue;
    const code = ascii(b, vendor, 4).replace(/\0/g, "").trim();
    if (code) list.add("Encoder vendor", code, "software");
    zero(vendor, vendor + 4);
    const name = e.dataStart + 42;
    if (handler !== "vide" || name + 32 > e.end) continue;
    list.add("Encoder name", ascii(b, name + 1, Math.min(31, b[name])), "software");
    zero(name, name + 32);
  }
}

/* ---------------------------------------------------------- metadata boxes */

function printable(data: Uint8Array): string | null {
  const text = decodeUtf8(data).replace(/\0+$/, "");
  return text && !/[\0-\x08\x0e-\x1f\ufffd]/.test(text) ? text : null;
}

function parseUdta(b: Uint8Array, box: Box, list: FieldList) {
  let seen = box.dataStart;
  for (const x of boxes(b, box.dataStart, box.end)) {
    seen = x.end;
    const d = b.subarray(x.dataStart, x.end);
    if (x.type === "meta") parseMeta(b, x, list);
    else if (x.type === "XMP_") list.xmp(decodeUtf8(d), d.length);
    else if (x.type === "thmb") list.add("Embedded thumbnail", `${d.length} bytes`, "personal");
    else if (x.type === "chpl") list.add("Chapter list", `${d.length} bytes`, "personal");
    else if (x.type[0] === "©" && d.length >= 4 && u16be(d, 0) + 4 <= d.length) {
      const text = decodeUtf8(d.subarray(4, 4 + u16be(d, 0)));
      list.tag(x.type, x.type === "©xyz" ? formatIso6709(text) : text);
    } else if (x.type === "loci") {
      const nameEnd = d.indexOf(0, 6);
      const p = nameEnd + 2;
      const fixed = (o: number) => (u32be(d, o) | 0) / 65536;
      if (nameEnd > 0 && p + 8 <= d.length) {
        list.add("GPS location", `${fixed(p + 4).toFixed(5)}, ${fixed(p).toFixed(5)} ${decodeUtf8(d.subarray(6, nameEnd))}`, "location");
      } else list.add("GPS location", `${d.length} bytes`, "location");
    } else if (/^(titl|auth|cprt|dscp|perf|gnre)$/.test(x.type)) {
      list.tag(x.type, printable(d.subarray(6)) ?? `${d.length} bytes`);
    } else if (d.some((v) => v !== 0)) {
      const text = printable(d);
      if (text) list.tag(x.type, text);
      else list.add(`Vendor data (${x.type})`, `${d.length} bytes`, "technical");
    }
  }
  if (b.subarray(seen, box.end).some((v) => v !== 0)) list.add("User data", `${box.end - seen} bytes`, "technical");
}

function parseMeta(b: Uint8Array, box: Box, list: FieldList) {
  const before = list.fields.length;
  // QuickTime omits the 4-byte version field that ISO files have.
  const start = ascii(b, box.dataStart + 4, 4) === "hdlr" ? box.dataStart : box.dataStart + 4;
  const kids = [...boxes(b, start, box.end)];
  const keys: string[] = [];
  const keysBox = kids.find((k) => k.type === "keys");
  if (keysBox) for (const k of boxes(b, keysBox.dataStart + 8, keysBox.end)) keys.push(decodeUtf8(b.subarray(k.dataStart, k.end)));
  for (const ilst of kids.filter((k) => k.type === "ilst")) {
    for (const item of boxes(b, ilst.dataStart, ilst.end)) {
      let name = keys[u32be(b, item.start + 4) - 1] ?? item.type;
      for (const x of boxes(b, item.dataStart, item.end)) {
        if (x.type === "name") name = decodeUtf8(b.subarray(x.dataStart + 4, x.end));
        if (x.type !== "data") continue;
        const type = u32be(b, x.dataStart);
        const d = b.subarray(x.dataStart + 8, x.end);
        if (type === 13 || type === 14 || type === 27 || name === "covr") list.add("Embedded picture", `${d.length} bytes`, "personal");
        else {
          const text = type === 2 ? new TextDecoder("utf-16be").decode(d) : type === 1 ? decodeUtf8(d) : null;
          const num = d.length === 4 && type === 23 ? new DataView(d.buffer, d.byteOffset).getFloat32(0) : d.length <= 4 && type !== 0 ? d.reduce((n, v) => n * 256 + v, 0) : null;
          const value = text ?? (num !== null ? String(num) : `${d.length} bytes`);
          list.tag(name, /ISO6709|©xyz/.test(name) ? formatIso6709(value) : value);
        }
      }
    }
  }
  if (list.fields.length === before) list.add("Metadata block", `${box.end - box.start} bytes`, "technical");
}

/** True when the bytes look like the start of an MP4/MOV family file. */
export function isMp4(head: Uint8Array): boolean {
  const type = ascii(head, 4, 4);
  if (type === "ftyp") return !/^(hei[cxms]|hev[cxms]|mif[12]|msf1|avi[fs]|crx )$/.test(ascii(head, 8, 4));
  return ["moov", "mdat", "wide", "free", "skip"].includes(type) && u32be(head, 0) !== 0;
}

