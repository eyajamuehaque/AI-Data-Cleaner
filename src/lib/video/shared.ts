/**
 * Shared pieces of the video cleaner.
 *
 * Videos are cleaned in place: every metadata block is overwritten with an
 * empty padding block of exactly the same size. Nothing moves, so the offsets
 * stored in the file stay valid, the audio and video data are untouched, and
 * the result can be assembled from slices of the original file without loading
 * it into memory.
 */
import type { FieldCategory } from "@/types/metadata";
import type { VideoField, VideoReport } from "@/types/video";
import { aiSourceTypeMention, aiToolMention, clip, xmpFields } from "../metadata/payload-parsers";

/** Overwrite [start, end) with `head` followed by zeros. */
export interface Patch {
  start: number;
  end: number;
  head?: Uint8Array;
}

export interface Analysis {
  report: VideoReport;
  patches: Patch[];
  /** Bytes from here on are cut off (data appended after the video). */
  end: number;
}

export const DAMAGED = "This video appears to be incomplete or damaged, so it can't be cleaned safely.";

const WINDOW = 64 * 1024;

/** Random access to a Blob with a small read-ahead window. */
export class BlobReader {
  private start = 0;
  private data = new Uint8Array(0);
  constructor(readonly blob: Blob) {}

  get size() {
    return this.blob.size;
  }

  /** Returns fewer bytes than requested only at the end of the file. */
  async read(start: number, length: number): Promise<Uint8Array> {
    const end = Math.min(this.size, start + length);
    if (start >= end) return new Uint8Array(0);
    if (start < this.start || end > this.start + this.data.length) {
      const chunk = this.blob.slice(start, Math.min(this.size, Math.max(end, start + WINDOW)));
      this.data = new Uint8Array(await chunk.arrayBuffer());
      this.start = start;
    }
    return this.data.subarray(start - this.start, end - this.start);
  }

  /** True when the range contains anything other than zeros. */
  async hasData(start: number, end: number): Promise<boolean> {
    const step = 1 << 20;
    for (let o = start; o < end; o += step) {
      const b = new Uint8Array(await this.blob.slice(o, Math.min(end, o + step)).arrayBuffer());
      if (b.some((v) => v !== 0)) return true;
    }
    return false;
  }
}

const ZERO_CHUNK = 1 << 20;

export function applyPatches(source: Blob, { patches, end, report }: Analysis): Blob {
  const zeros = new Blob([new Uint8Array(ZERO_CHUNK)]);
  const parts: BlobPart[] = [];
  let pos = 0;
  for (const p of [...patches].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const start = Math.max(p.start, pos);
    const stop = Math.min(p.end, end);
    if (stop <= start) continue;
    if (p.head && start !== p.start) throw new Error(DAMAGED);
    if (start > pos) parts.push(source.slice(pos, start));
    const head = p.head ?? new Uint8Array(0);
    if (head.length) parts.push(head.slice().buffer as ArrayBuffer);
    for (let left = stop - start - head.length; left > 0; left -= ZERO_CHUNK) parts.push(zeros.slice(0, Math.min(left, ZERO_CHUNK)));
    pos = stop;
  }
  if (pos < end) parts.push(source.slice(pos, end));
  return new Blob(parts, { type: report.mime });
}

/** Collects report fields, dropping empty values and exact duplicates. */
export class FieldList {
  readonly fields: VideoField[] = [];
  readonly ai = new Set<string>();

  add(label: string, value: string, category: FieldCategory, action: VideoField["action"] = "remove") {
    const v = clip(value.replace(/\0/g, " "));
    if (!v || this.fields.some((f) => f.label === label && f.value === v && f.action === action)) return;
    this.fields.push({ label, value: v, category, action });
    const type = aiSourceTypeMention(v);
    const tool = category === "software" || category === "provenance" ? aiToolMention(v) : null;
    if (type) this.ai.add(`${label} declares "${type}" (an explicit AI/synthetic-media declaration).`);
    else if (tool) this.ai.add(`${label} names an AI tool: "${tool}".`);
  }

  /** Adds a tag whose meaning is derived from its name. */
  tag(name: string, value: string) {
    this.add(tagLabel(name), value, tagCategory(name));
  }

  xmp(xml: string, bytes: number) {
    const { fields, ai } = xmpFields(xml);
    for (const f of fields) this.add(`XMP ${f.label}`, f.value, f.category);
    for (const a of ai) this.ai.add(a);
    if (!fields.length) this.add("XMP metadata", `${bytes} bytes`, "technical");
  }

  c2pa(ascii: string, bytes: number) {
    this.add("Content Credentials (C2PA)", `${bytes} bytes`, "provenance");
    const type = aiSourceTypeMention(ascii);
    if (type) this.ai.add(`Content Credentials declare "${type}" (an explicit AI/synthetic-media declaration).`);
  }
}

const TAG_LABELS: Record<string, string> = {
  "©nam": "Title",
  "©ART": "Artist",
  "©aut": "Author",
  "©alb": "Album",
  "©cmt": "Comment",
  "©cpy": "Copyright",
  "©day": "Date",
  "©des": "Description",
  "©inf": "Information",
  "©gen": "Genre",
  "©mak": "Camera make",
  "©mod": "Camera model",
  "©swr": "Software",
  "©too": "Encoding tool",
  "©enc": "Encoded by",
  "©xyz": "GPS location",
  aART: "Album artist",
  auth: "Author",
  cprt: "Copyright",
  desc: "Description",
  dscp: "Description",
  ldes: "Long description",
  perf: "Performer",
  titl: "Title",
  yrrc: "Recording year",
  name: "Name",
  "com.apple.quicktime.location.ISO6709": "GPS location",
  "com.apple.quicktime.creationdate": "Date recorded",
};

export function tagLabel(name: string): string {
  if (TAG_LABELS[name]) return TAG_LABELS[name];
  const short = name.replace(/^com\.(apple\.quicktime|android|apple\.iTunes)\./, "").replace(/[._-]+/g, " ").trim();
  return short.replace(/^./, (c) => c.toUpperCase());
}

export function tagCategory(name: string): FieldCategory {
  const s = `${name} ${tagLabel(name)}`.toLowerCase();
  if (/gps|location|latitude|longitude/.test(s)) return "location";
  if (/uuid|identifier|unique|muid/.test(s)) return "provenance";
  if (/\b(make|model|camera|lens|manufacturer|firmware|firm|came|serial)\b/.test(s)) return "camera";
  if (/duration|bps|number_of|_statistics/.test(s)) return "technical";
  if (/software|encod|tool|muxing|writing|android version|compatible_brands|major_brand/.test(s)) return "software";
  if (/date|time|year/.test(s)) return "creation";
  return "personal";
}

/** "+52.5200+013.4050+034.000/" → "52.52, 13.405 (altitude 34 m)" */
export function formatIso6709(v: string): string {
  const m = v.match(/^([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?/);
  if (!m) return v;
  return `${Number(m[1])}, ${Number(m[2])}${m[3] ? ` (altitude ${Number(m[3])} m)` : ""}`;
}

export function formatDate(ms: number): string | null {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : `${d.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}
