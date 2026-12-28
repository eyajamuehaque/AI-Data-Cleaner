/** WebM and Matroska (EBML) metadata cleaner. */
import type { VideoOptions, VideoReport } from "@/types/video";
import { ascii, decodeUtf8 } from "../utils/bytes";
import { BlobReader, DAMAGED, FieldList, formatDate, type Analysis, type Patch } from "./shared";

const ID = {
  ebml: 0x1a45dfa3, docType: 0x4282, segment: 0x18538067, void: 0xec, crc: 0xbf,
  seekHead: 0x114d9b74, seek: 0x4dbb, seekId: 0x53ab,
  info: 0x1549a966, tracks: 0x1654ae6b, cluster: 0x1f43b675, cues: 0x1c53bb6b,
  attachments: 0x1941a469, chapters: 0x1043a770, tags: 0x1254c367,
  timescale: 0x2ad7b1, duration: 0x4489, date: 0x4461,
  trackEntry: 0xae, trackType: 0x83, trackName: 0x536e, video: 0xe0, width: 0xb0, height: 0xba,
  tag: 0x7373, simpleTag: 0x67c8, tagName: 0x45a3, tagString: 0x4487, tagBinary: 0x4485,
  attachedFile: 0x61a7, fileName: 0x466e,
} as const;

const LEVEL1 = new Set<number>([ID.seekHead, ID.info, ID.tracks, ID.cluster, ID.cues, ID.attachments, ID.chapters, ID.tags]);

/** Optional Info elements that identify the file, the author or related files. */
const INFO_DROP: Record<number, string> = {
  0x7ba9: "Title", 0x73a4: "Unique file ID", 0x7384: "Original file name", 0x3cb923: "Previous file ID", 0x3c83ab: "Previous file name",
  0x3eb923: "Next file ID", 0x3e83bb: "Next file name", 0x4444: "File family ID",
};
/** Mandatory Info elements: their text is blanked instead. */
const INFO_BLANK: Record<number, string> = { 0x4d80: "Writing library", 0x5741: "Writing application" };
const TRACK_DROP: Record<number, string> = { 0x536e: "Track name", 0x258688: "Codec name", 0x3a9697: "Codec settings", 0x3b4040: "Codec info URL", 0x26b240: "Codec download URL" };

interface El {
  id: number;
  start: number;
  dataStart: number;
  /** -1 when the size is unknown (live recordings). */
  end: number;
}

function header(b: Uint8Array, o: number, base: number): El | null {
  const lead = (v: number) => Math.clz32(v) - 23;
  if (o >= b.length) return null;
  const idLen = lead(b[o]);
  if (idLen > 4 || o + idLen >= b.length) return null;
  let id = 0;
  for (let i = 0; i < idLen; i++) id = id * 256 + b[o + i];
  const p = o + idLen;
  const n = lead(b[p]);
  if (n > 8 || p + n > b.length) return null;
  let size = b[p] & (0xff >> n);
  let unknown = size === 0xff >> n;
  for (let i = 1; i < n; i++) {
    size = size * 256 + b[p + i];
    unknown &&= b[p + i] === 0xff;
  }
  return { id, start: base + o, dataStart: base + p + n, end: unknown ? -1 : base + p + n + size };
}

function* elements(b: Uint8Array, start = 0, end = b.length): Generator<El> {
  let o = start;
  while (o < end) {
    const e = header(b, o, 0);
    if (!e || e.end < 0 || e.end > end) throw new Error(DAMAGED);
    yield e;
    o = e.end;
  }
}

/** An empty Void element occupying exactly [start, end). */
function voidPatch(start: number, end: number): Patch {
  const total = end - start;
  if (total < 9) return { start, end, head: new Uint8Array([ID.void, 0x80 | (total - 2)]) };
  const head = new Uint8Array(9);
  head[0] = ID.void;
  head[1] = 0x01;
  let size = total - 9;
  for (let i = 8; i > 1; i--) {
    head[i] = size % 256;
    size = Math.floor(size / 256);
  }
  return { start, end, head };
}

const uint = (d: Uint8Array) => d.reduce((n, v) => n * 256 + v, 0);
const float = (d: Uint8Array) => {
  const v = new DataView(d.buffer, d.byteOffset, d.length);
  return d.length === 8 ? v.getFloat64(0) : d.length === 4 ? v.getFloat32(0) : 0;
};
const hex = (d: Uint8Array) => Array.from(d, (v) => v.toString(16).padStart(2, "0")).join("");

export async function analyzeWebm(blob: Blob, options: VideoOptions): Promise<Analysis> {
  const r = new BlobReader(blob);
  const list = new FieldList();
  const patches: Patch[] = [];
  const warnings: string[] = [];
  let docType = "matroska";
  let end = r.size;
  let durationSec: number | undefined;
  let width: number | undefined;
  let height: number | undefined;
  let sawTracks = false;

  const next = async (o: number) => header(await r.read(o, 12), 0, o);
  const load = async (e: El) => {
    if (e.end - e.dataStart > 128 * 1024 * 1024) throw new Error("This video's metadata is too large to process in a browser.");
    return new Uint8Array(await blob.slice(e.dataStart, e.end).arrayBuffer());
  };
  const drop = (e: El) => patches.push(voidPatch(e.start, e.end));
  const inner = (parent: El, e: El): El => ({ id: e.id, start: parent.dataStart + e.start, dataStart: parent.dataStart + e.dataStart, end: parent.dataStart + e.end });
  const removed = new Set<number>([ID.tags, ID.attachments, ...(options.removeText ? [ID.chapters] : [])]);

  const level1 = async (e: El) => {
    if (e.id === ID.crc) return drop(e); // The checksum no longer matches once metadata is gone.
    if (e.id === ID.void) {
      if (await r.hasData(e.dataStart, e.end)) {
        list.add("Leftover data in unused space", `${e.end - e.dataStart} bytes`, "technical");
        drop(e);
      }
      return;
    }
    if (e.id === ID.cluster || e.id === ID.cues) return;
    if (e.id === ID.chapters && !options.removeText) {
      list.add("Chapters", `${e.end - e.dataStart} bytes`, "technical", "keep");
      warnings.push("This video has chapters. Turn on “Also remove subtitles and chapters” to remove them.");
      return;
    }
    if (!LEVEL1.has(e.id)) {
      list.add("Vendor data", `${e.end - e.start} bytes`, "technical");
      return drop(e);
    }
    if (e.id === ID.attachments && e.end - e.dataStart > 128 * 1024 * 1024) {
      list.add("Attached files", `${e.end - e.start} bytes`, "personal");
      return drop(e);
    }
    const b = await load(e);
    if (e.id === ID.tags) {
      const before = list.fields.length;
      for (const t of elements(b)) if (t.id === ID.tag) readTags(b, t, list);
      if (list.fields.length === before) list.add("Tags", `${b.length} bytes`, "technical");
      return drop(e);
    }
    if (e.id === ID.attachments) {
      for (const f of elements(b)) {
        if (f.id !== ID.attachedFile) continue;
        const name = [...elements(b, f.dataStart, f.end)].find((x) => x.id === ID.fileName);
        list.add("Attached file", name ? decodeUtf8(b.subarray(name.dataStart, name.end)) : `${f.end - f.start} bytes`, "personal");
      }
      list.add("Attachments", `${b.length} bytes`, "personal");
      return drop(e);
    }
    if (e.id === ID.chapters) {
      list.add("Chapters", `${b.length} bytes`, "technical");
      return drop(e);
    }
    let scale = 1_000_000;
    let ticks = 0;
    for (const x of elements(b)) {
      const d = b.subarray(x.dataStart, x.end);
      const at = inner(e, x);
      if (x.id === ID.crc) drop(at);
      else if (x.id === ID.void) {
        if (!d.some((v) => v !== 0)) continue;
        list.add("Leftover data in unused space", `${d.length} bytes`, "technical");
        drop(at);
      } else if (e.id === ID.seekHead && x.id === ID.seek) {
        const target = [...elements(b, x.dataStart, x.end)].find((s) => s.id === ID.seekId);
        if (target && removed.has(uint(b.subarray(target.dataStart, target.end)))) drop(at);
      } else if (e.id === ID.info) {
        if (x.id === ID.timescale) scale = uint(d);
        else if (x.id === ID.duration) ticks = float(d);
        else if (x.id === ID.date) {
          const ns = d.length === 8 ? Number(new DataView(d.buffer, d.byteOffset).getBigInt64(0)) : 0;
          list.add("Date created", formatDate(Date.UTC(2001, 0, 1) + ns / 1e6) ?? hex(d), "creation");
          drop(at);
        } else if (INFO_DROP[x.id]) {
          const id = /ID$/.test(INFO_DROP[x.id]);
          list.add(INFO_DROP[x.id], id ? hex(d) : decodeUtf8(d), id ? "provenance" : "personal");
          drop(at);
        } else if (INFO_BLANK[x.id]) {
          list.add(INFO_BLANK[x.id], decodeUtf8(d), "software");
          patches.push({ start: at.dataStart, end: at.end });
        }
      } else if (e.id === ID.tracks && x.id === ID.trackEntry) {
        for (const y of elements(b, x.dataStart, x.end)) {
          const v = b.subarray(y.dataStart, y.end);
          if (y.id === ID.crc) drop(inner(e, y));
          else if (TRACK_DROP[y.id]) {
            list.add(TRACK_DROP[y.id], decodeUtf8(v), "software");
            drop(inner(e, y));
          } else if (y.id === ID.trackType && ![1, 2].includes(uint(v))) {
            const text = uint(v) === 17;
            list.add(text ? "Subtitle track" : "Embedded data track", "Kept: can't be removed from WebM/MKV files", text ? "technical" : "location", "keep");
            warnings.push(`${text ? "Subtitles" : "Embedded data tracks"} can't be removed from WebM/MKV files, so they were kept.`);
          } else if (y.id === ID.video) {
            for (const z of elements(b, y.dataStart, y.end)) {
              if (z.id === ID.width) width ??= uint(b.subarray(z.dataStart, z.end));
              if (z.id === ID.height) height ??= uint(b.subarray(z.dataStart, z.end));
            }
          }
        }
        sawTracks = true;
      }
    }
    if (e.id === ID.info && ticks) durationSec = (ticks * scale) / 1e9;
  };

  /** Live recordings omit cluster sizes: walk the blocks until the next section. */
  const clusterEnd = async (from: number, limit: number) => {
    let o = from;
    while (o < limit) {
      const e = await next(o);
      if (!e || LEVEL1.has(e.id) || e.id === ID.segment || e.id === ID.ebml) return o;
      if (e.end < 0) throw new Error(DAMAGED);
      o = e.end;
    }
    return Math.min(o, limit);
  };

  for (let o = 0; o < r.size; ) {
    const e = await next(o);
    if (e?.id === ID.ebml && e.end > 0 && e.end <= r.size) {
      const b = await load(e);
      for (const x of elements(b)) if (x.id === ID.docType) docType = ascii(b, x.dataStart, x.end - x.dataStart).replace(/\0/g, "");
      o = e.end;
    } else if (e?.id === ID.segment) {
      const stop = e.end < 0 ? r.size : e.end;
      if (stop > r.size) throw new Error(DAMAGED);
      let p = e.dataStart;
      while (p < stop) {
        const c = await next(p);
        if (c && c.end < 0 && c.id === ID.cluster) c.end = await clusterEnd(c.dataStart, stop);
        if (!c || c.end < 0 || c.end > stop) throw new Error(DAMAGED);
        await level1(c);
        p = c.end;
      }
      o = stop;
    } else if (e?.id === ID.void && e.end > 0 && e.end <= r.size) {
      await level1(e);
      o = e.end;
    } else {
      if (!sawTracks) throw new Error(DAMAGED);
      if (await r.hasData(o, r.size)) list.add("Data after the video", `${r.size - o} bytes`, "technical");
      end = o;
      break;
    }
  }
  if (!sawTracks) throw new Error(DAMAGED);

  const webm = docType === "webm";
  const report: VideoReport = {
    container: "webm",
    formatLabel: webm ? "WebM" : "MKV",
    mime: webm ? "video/webm" : "video/x-matroska",
    extension: webm ? "webm" : "mkv",
    fields: list.fields,
    aiDeclarations: [...list.ai],
    warnings: [...new Set(warnings)],
    durationSec,
    width,
    height,
  };
  return { report, patches, end };
}

function readTags(b: Uint8Array, parent: El, list: FieldList) {
  for (const e of elements(b, parent.dataStart, parent.end)) {
    if (e.id !== ID.simpleTag) continue;
    let name = "Tag";
    let value = "";
    for (const x of elements(b, e.dataStart, e.end)) {
      if (x.id === ID.tagName) name = decodeUtf8(b.subarray(x.dataStart, x.end));
      else if (x.id === ID.tagString) value = decodeUtf8(b.subarray(x.dataStart, x.end));
      else if (x.id === ID.tagBinary) value = `${x.end - x.dataStart} bytes`;
    }
    list.tag(name, value);
    readTags(b, e, list);
  }
}
