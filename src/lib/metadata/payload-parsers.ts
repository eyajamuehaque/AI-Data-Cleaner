/**
 * Parsers for metadata payloads that live inside containers:
 * XMP (XML), IPTC-IIM (Photoshop IRB), ICC profiles and PNG text chunks.
 * They are pure functions (no DOM) so they run inside Web Workers.
 */
import type { FieldCategory, FieldSource, MetadataField } from "@/types/metadata";
import { ascii, decodeLatin1, decodeUtf8, u16be, u32be } from "../utils/bytes";

const MAX_VALUE = 400;

export function clip(v: string): string {
  const s = v.replace(/\s+/g, " ").trim();
  return s.length > MAX_VALUE ? `${s.slice(0, MAX_VALUE)}…` : s;
}

function humanize(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}

/* ---------------------------------------------------------------- AI hints */

const AI_TOOL_PATTERN =
  /(firefly|dall[·\-\s]?e|midjourney|stable[\s-]?diffusion|comfyui|automatic1111|invokeai|novelai|imagen|openai|chatgpt|gpt-4o|gpt-image|leonardo\.ai|ideogram|flux\.1|black forest labs|gemini|bing image creator|image creator from designer|runway|sdxl)/i;

export function aiToolMention(value: string): string | null {
  const m = value.match(AI_TOOL_PATTERN);
  return m ? m[0] : null;
}

const AI_SOURCE_TYPES = ["trainedAlgorithmicMedia", "compositeWithTrainedAlgorithmicMedia", "algorithmicMedia", "compositeSynthetic"];

export function aiSourceTypeMention(value: string): string | null {
  return AI_SOURCE_TYPES.find((t) => value.includes(t)) ?? null;
}

/* --------------------------------------------------------------------- XMP */

const XML_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    }
    return XML_ENTITIES[e.toLowerCase()] ?? "";
  });
}

const STRUCTURAL_PREFIXES = new Set(["rdf", "xmlns", "xml", "x"]);

export function xmpCategory(prefix: string, local: string): FieldCategory {
  const key = `${prefix}:${local}`.toLowerCase();
  const l = local.toLowerCase();
  if (/gps|latitude|longitude|altitude|city|state|country|location|sublocation|province|worldregion/.test(l)) return "location";
  if (/documentid|instanceid|derivedfrom|digitalsourcetype|manifest|c2pa|ingredient|provenance/.test(l) || prefix === "xmpMM" || prefix === "stRef") {
    return "provenance";
  }
  if (/creatortool|softwareagent|software|history|processversion|toolkit/.test(l) || prefix === "crs" || prefix === "photoshop" && l === "history") {
    return "software";
  }
  if (/date|when|time/.test(l)) return "creation";
  if (prefix === "aux" || prefix === "exifEX" || /^(tiff:make|tiff:model)$/.test(key) || /lens|serial|fnumber|exposure|iso|focal|flash|aperture|shutter|metering|whitebalance/.test(l)) {
    return "camera";
  }
  if (/creator|author|rights|copyright|owner|credit|byline|captionwriter|contact|email|phone|address|usage|webstatement|marked|description|title|subject|keyword|headline|label|rating|instructions|person|artist|source/.test(l)) {
    return "personal";
  }
  return "technical";
}

interface XmpProperty {
  key: string;
  values: string[];
}

/** Flatten an XMP packet into simple key → values pairs. */
export function flattenXmp(xml: string): XmpProperty[] {
  const props = new Map<string, string[]>();
  const add = (key: string, value: string) => {
    const v = decodeEntities(value).trim();
    if (!v) return;
    const list = props.get(key) ?? [];
    if (list.length < 50) list.push(v);
    props.set(key, list);
  };
  const stack: string[] = [];
  const tokenRe =
    /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w.-]+(?::[\w.-]+)?)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  const attrRe = /([\w.-]+):([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  const nearestProperty = (): string | null => {
    for (let i = stack.length - 1; i >= 0; i--) {
      const p = stack[i].split(":")[0];
      if (!STRUCTURAL_PREFIXES.has(p)) return stack[i];
    }
    return null;
  };
  let m: RegExpExecArray | null;
  let guard = 0;
  while ((m = tokenRe.exec(xml)) && guard++ < 200000) {
    const [, cdata, closing, name, attrs, selfClosing, text] = m;
    if (cdata !== undefined) {
      const p = nearestProperty();
      if (p) add(p, cdata);
      continue;
    }
    if (name) {
      if (closing) {
        const idx = stack.lastIndexOf(name);
        if (idx >= 0) stack.length = idx;
        continue;
      }
      if (attrs) {
        let a: RegExpExecArray | null;
        attrRe.lastIndex = 0;
        while ((a = attrRe.exec(attrs))) {
          const prefix = a[1];
          if (STRUCTURAL_PREFIXES.has(prefix)) continue;
          add(`${prefix}:${a[2]}`, a[3] ?? a[4] ?? "");
        }
      }
      if (!selfClosing) stack.push(name);
      continue;
    }
    if (text !== undefined && text.trim()) {
      const p = nearestProperty();
      if (p) add(p, text);
    }
  }
  return Array.from(props, ([key, values]) => ({ key, values }));
}

export function xmpFields(xml: string): { fields: MetadataField[]; ai: string[] } {
  const fields: MetadataField[] = [];
  const ai: string[] = [];
  for (const { key, values } of flattenXmp(xml)) {
    const [prefix, local = prefix] = key.split(":");
    const value = clip(Array.from(new Set(values)).join(", "));
    fields.push({ key: `xmp:${key}`, label: humanize(local), value, category: xmpCategory(prefix, local), source: "XMP" });
    const st = aiSourceTypeMention(value);
    if (st && /digitalsourcetype/i.test(local)) ai.push(`XMP declares DigitalSourceType "${st}" (an explicit AI/synthetic-media declaration).`);
    else if (/creatortool|softwareagent|software/i.test(local)) {
      const tool = aiToolMention(value);
      if (tool) ai.push(`XMP ${humanize(local)} names an AI tool: "${tool}".`);
    }
  }
  return { fields, ai: Array.from(new Set(ai)) };
}

/* -------------------------------------------------------------------- IPTC */

const IPTC_DATASETS: Record<number, { label: string; category: FieldCategory }> = {
  5: { label: "Object Name (Title)", category: "personal" },
  7: { label: "Edit Status", category: "technical" },
  10: { label: "Urgency", category: "technical" },
  12: { label: "Subject Reference", category: "personal" },
  15: { label: "Category", category: "personal" },
  20: { label: "Supplemental Categories", category: "personal" },
  22: { label: "Fixture Identifier", category: "personal" },
  25: { label: "Keywords", category: "personal" },
  26: { label: "Content Location Code", category: "location" },
  27: { label: "Content Location Name", category: "location" },
  40: { label: "Special Instructions", category: "personal" },
  55: { label: "Date Created", category: "creation" },
  60: { label: "Time Created", category: "creation" },
  62: { label: "Digital Creation Date", category: "creation" },
  63: { label: "Digital Creation Time", category: "creation" },
  65: { label: "Originating Program", category: "software" },
  70: { label: "Program Version", category: "software" },
  80: { label: "By-line (Creator)", category: "personal" },
  85: { label: "By-line Title", category: "personal" },
  90: { label: "City", category: "location" },
  92: { label: "Sub-location", category: "location" },
  95: { label: "Province/State", category: "location" },
  100: { label: "Country Code", category: "location" },
  101: { label: "Country", category: "location" },
  103: { label: "Original Transmission Reference", category: "personal" },
  105: { label: "Headline", category: "personal" },
  110: { label: "Credit", category: "personal" },
  115: { label: "Source", category: "personal" },
  116: { label: "Copyright Notice", category: "personal" },
  118: { label: "Contact", category: "personal" },
  120: { label: "Caption / Description", category: "personal" },
  122: { label: "Caption Writer", category: "personal" },
};

export interface IrbResource {
  id: number;
  name: string;
  data: Uint8Array;
}

/** Parse Photoshop Image Resource Blocks (8BIM). */
export function parseIrb(b: Uint8Array): IrbResource[] {
  const out: IrbResource[] = [];
  let o = 0;
  while (o + 12 <= b.length && out.length < 500) {
    if (ascii(b, o, 4) !== "8BIM") break;
    const id = u16be(b, o + 4);
    const nameLen = b[o + 6];
    let p = o + 7 + nameLen;
    if ((nameLen + 1) % 2) p++; // pascal string padded to even
    if (p + 4 > b.length) break;
    const size = u32be(b, p);
    const start = p + 4;
    if (start + size > b.length) break;
    out.push({ id, name: decodeLatin1(b.subarray(o + 7, o + 7 + nameLen)), data: b.subarray(start, start + size) });
    o = start + size + (size % 2);
  }
  return out;
}

export function iptcFields(iim: Uint8Array): MetadataField[] {
  const values = new Map<number, string[]>();
  let utf8 = false;
  let o = 0;
  while (o + 5 <= iim.length) {
    if (iim[o] !== 0x1c) {
      o++;
      continue;
    }
    const record = iim[o + 1];
    const dataset = iim[o + 2];
    let len = u16be(iim, o + 3);
    let start = o + 5;
    if (len & 0x8000) {
      const n = len & 0x7fff;
      len = 0;
      for (let i = 0; i < n && i < 4; i++) len = len * 256 + iim[start + i];
      start += n;
    }
    if (start + len > iim.length) break;
    const data = iim.subarray(start, start + len);
    if (record === 1 && dataset === 90) {
      // Coded character set: ESC % G = UTF-8
      utf8 = data.length >= 3 && data[0] === 0x1b && data[1] === 0x25 && data[2] === 0x47;
    } else if (record === 2 && dataset !== 0) {
      const list = values.get(dataset) ?? [];
      list.push((utf8 ? decodeUtf8(data) : decodeLatin1(data)).trim());
      values.set(dataset, list);
    }
    o = start + len;
  }
  const fields: MetadataField[] = [];
  for (const [ds, list] of values) {
    const def = IPTC_DATASETS[ds] ?? { label: `IPTC 2:${ds}`, category: "technical" as FieldCategory };
    fields.push({ key: `iptc:${ds}`, label: def.label, value: clip(list.filter(Boolean).join(", ")), category: def.category, source: "IPTC" });
  }
  return fields;
}

/* --------------------------------------------------------------------- ICC */

export function iccFields(icc: Uint8Array): MetadataField[] {
  const fields: MetadataField[] = [];
  if (icc.length < 132 || ascii(icc, 36, 4) !== "acsp") {
    return [{ key: "icc:raw", label: "ICC Profile", value: `${icc.length} bytes (unrecognised)`, category: "technical", source: "ICC" }];
  }
  const readText = (sig: string): string | null => {
    const count = u32be(icc, 128);
    for (let i = 0; i < count && i < 100; i++) {
      const p = 132 + i * 12;
      if (p + 12 > icc.length) break;
      if (ascii(icc, p, 4) !== sig) continue;
      const off = u32be(icc, p + 4);
      const size = u32be(icc, p + 8);
      if (off + size > icc.length || size < 12) return null;
      const type = ascii(icc, off, 4);
      if (type === "desc") {
        const n = u32be(icc, off + 8);
        return decodeLatin1(icc.subarray(off + 12, off + 12 + Math.max(0, n - 1)));
      }
      if (type === "text") return decodeLatin1(icc.subarray(off + 8, off + size)).replace(/\0+$/, "");
      if (type === "mluc") {
        const recLen = u32be(icc, off + 12);
        if (recLen < 12) return null;
        const len = u32be(icc, off + 20);
        const so = u32be(icc, off + 24);
        return new TextDecoder("utf-16be").decode(icc.subarray(off + so, off + so + len));
      }
      return null;
    }
    return null;
  };
  const desc = readText("desc");
  const cprt = readText("cprt");
  fields.push({ key: "icc:desc", label: "Color Profile", value: clip(desc || "Unnamed profile"), category: "technical", source: "ICC" });
  const cmm = ascii(icc, 4, 4).trim();
  if (cmm) fields.push({ key: "icc:cmm", label: "Profile CMM", value: cmm, category: "technical", source: "ICC" });
  if (cprt) fields.push({ key: "icc:cprt", label: "Profile Copyright", value: clip(cprt), category: "technical", source: "ICC" });
  return fields;
}

/* ---------------------------------------------------------------- PNG text */

const AI_PNG_KEYWORDS = /^(parameters|prompt|workflow|negative_prompt|sd-metadata|invokeai_metadata|dream|generation_data|comfy|novelai|aigc)$/i;

export function pngTextCategory(keyword: string): FieldCategory {
  const k = keyword.toLowerCase();
  if (AI_PNG_KEYWORDS.test(keyword)) return "provenance";
  if (k === "software") return "software";
  if (k === "creation time" || k.includes("date")) return "creation";
  if (k === "source") return "camera";
  if (/author|copyright|title|description|comment|disclaimer|warning|artist/.test(k)) return "personal";
  return "technical";
}

export function pngTextField(keyword: string, text: string, source: FieldSource = "PNG text"): { field: MetadataField; ai: string | null } {
  const category = pngTextCategory(keyword);
  let ai: string | null = null;
  if (AI_PNG_KEYWORDS.test(keyword)) ai = `PNG text chunk "${keyword}" contains image-generation data (commonly written by AI image generators).`;
  else {
    const tool = aiToolMention(text);
    if (tool && /software|comment|description|source/i.test(keyword)) ai = `PNG text "${keyword}" names an AI tool: "${tool}".`;
  }
  return { field: { key: `text:${keyword}`, label: keyword, value: clip(text), category, source }, ai };
}

export async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  try {
    const ds = new DecompressionStream("deflate");
    const stream = new Blob([data.slice().buffer as ArrayBuffer]).stream().pipeThrough(ds);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}
