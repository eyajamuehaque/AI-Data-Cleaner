/**
 * Independent byte builders for test fixtures. Deliberately separate from the
 * production code so tests don't validate the code against itself.
 */

type Value = { type: 2; value: string } | { type: 3 | 4; value: number[] } | { type: 5; value: [number, number][] } | { type: 7; value: number[] };
export interface Tag {
  tag: number;
  v: Value;
}

const sizes: Record<number, number> = { 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 };

function enc(v: Value, little: boolean): Uint8Array {
  const count = v.type === 2 ? v.value.length + 1 : v.value.length;
  const out = new Uint8Array(count * sizes[v.type]);
  const dv = new DataView(out.buffer);
  if (v.type === 2) for (let i = 0; i < v.value.length; i++) out[i] = v.value.charCodeAt(i);
  else if (v.type === 3) v.value.forEach((n, i) => dv.setUint16(i * 2, n, little));
  else if (v.type === 4) v.value.forEach((n, i) => dv.setUint32(i * 4, n, little));
  else if (v.type === 5)
    v.value.forEach(([n, d], i) => {
      dv.setUint32(i * 8, n, little);
      dv.setUint32(i * 8 + 4, d, little);
    });
  else v.value.forEach((n, i) => (out[i] = n));
  return out;
}

export interface TiffSpec {
  little?: boolean;
  ifd0: Tag[];
  exif?: Tag[];
  gps?: Tag[];
  thumbnail?: Uint8Array;
}

/** Build a TIFF/EXIF structure. Layout: header, IFD0, EXIF IFD, GPS IFD, IFD1, data. */
export function buildTiff(spec: TiffSpec): Uint8Array {
  const little = spec.little ?? true;
  const ifd0 = [...spec.ifd0];
  const exif = spec.exif ?? [];
  const gps = spec.gps ?? [];
  if (exif.length) ifd0.push({ tag: 0x8769, v: { type: 4, value: [0] } });
  if (gps.length) ifd0.push({ tag: 0x8825, v: { type: 4, value: [0] } });
  ifd0.sort((a, b) => a.tag - b.tag);
  const ifd1: Tag[] = spec.thumbnail
    ? [
        { tag: 0x0103, v: { type: 3, value: [6] } },
        { tag: 0x0201, v: { type: 4, value: [0] } },
        { tag: 0x0202, v: { type: 4, value: [spec.thumbnail.length] } },
      ]
    : [];
  const ifds = [ifd0, exif, gps, ifd1].filter((x) => x.length);
  const ifdLen = (t: Tag[]) => 2 + t.length * 12 + 4;
  let offset = 8;
  const ifdOffsets = new Map<Tag[], number>();
  for (const t of ifds) {
    ifdOffsets.set(t, offset);
    offset += ifdLen(t);
  }
  const dataStart = offset;
  const buf = new Uint8Array(dataStart + 65536);
  const dv = new DataView(buf.buffer);
  buf[0] = buf[1] = little ? 0x49 : 0x4d;
  dv.setUint16(2, 42, little);
  dv.setUint32(4, 8, little);
  let data = dataStart;
  let thumbOffset = 0;
  if (spec.thumbnail) {
    thumbOffset = data;
    buf.set(spec.thumbnail, data);
    data += spec.thumbnail.length;
  }
  for (const t of ifds) {
    const o = ifdOffsets.get(t)!;
    dv.setUint16(o, t.length, little);
    t.forEach((e, i) => {
      const p = o + 2 + i * 12;
      let v = e.v;
      if (e.tag === 0x8769) v = { type: 4, value: [ifdOffsets.get(exif)!] };
      if (e.tag === 0x8825) v = { type: 4, value: [ifdOffsets.get(gps)!] };
      if (e.tag === 0x0201 && t === ifd1) v = { type: 4, value: [thumbOffset] };
      const bytes = enc(v, little);
      const count = v.type === 2 ? v.value.length + 1 : v.value.length;
      dv.setUint16(p, e.tag, little);
      dv.setUint16(p + 2, v.type, little);
      dv.setUint32(p + 4, count, little);
      if (bytes.length <= 4) buf.set(bytes, p + 8);
      else {
        dv.setUint32(p + 8, data, little);
        buf.set(bytes, data);
        data += bytes.length + (bytes.length & 1);
      }
    });
    const next = t === ifd0 && ifd1.length ? ifdOffsets.get(ifd1)! : 0;
    dv.setUint32(o + 2 + t.length * 12, next, little);
  }
  return buf.slice(0, data);
}

export const ascii = (s: string) => new TextEncoder().encode(s);

export function cat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function jpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const len = payload.length + 2;
  return cat(new Uint8Array([0xff, marker, len >> 8, len & 0xff]), payload);
}

/** Sample EXIF with every category populated. */
export function sampleExif(opts: { orientation?: number; little?: boolean } = {}): Uint8Array {
  return buildTiff({
    little: opts.little,
    ifd0: [
      { tag: 0x010f, v: { type: 2, value: "TestCam" } },
      { tag: 0x0110, v: { type: 2, value: "Model X100" } },
      { tag: 0x0112, v: { type: 3, value: [opts.orientation ?? 6] } },
      { tag: 0x0131, v: { type: 2, value: "PhotoEditor 9.1" } },
      { tag: 0x0132, v: { type: 2, value: "2024:05:01 10:11:12" } },
      { tag: 0x013b, v: { type: 2, value: "Jane Photographer" } },
      { tag: 0x8298, v: { type: 2, value: "(c) Jane" } },
      { tag: 0x011a, v: { type: 5, value: [[72, 1]] } },
    ],
    exif: [
      { tag: 0x829d, v: { type: 5, value: [[28, 10]] } },
      { tag: 0x9003, v: { type: 2, value: "2024:05:01 10:11:12" } },
      { tag: 0xa431, v: { type: 2, value: "SN123456" } },
      { tag: 0x927c, v: { type: 7, value: [1, 2, 3, 4, 5, 6, 7, 8] } },
    ],
    gps: [
      { tag: 0x0001, v: { type: 2, value: "N" } },
      { tag: 0x0002, v: { type: 5, value: [[52, 1], [31, 1], [1200, 100]] } },
      { tag: 0x0003, v: { type: 2, value: "E" } },
      { tag: 0x0004, v: { type: 5, value: [[13, 1], [24, 1], [3600, 100]] } },
    ],
    thumbnail: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
  });
}

export const SAMPLE_XMP = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"
 xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:exif="http://ns.adobe.com/exif/1.0/"
 xmp:CreatorTool="Adobe Firefly" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia"
 exif:GPSLatitude="52,31.2N">
<dc:creator><rdf:Seq><rdf:li>Jane Photographer</rdf:li></rdf:Seq></dc:creator>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Secret place</rdf:li></rdf:Alt></dc:title>
</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

/** IPTC-IIM in a Photoshop IRB (APP13 payload, including the "Photoshop 3.0" header). */
export function sampleApp13(): Uint8Array {
  const ds = (n: number, text: string) => {
    const t = ascii(text);
    return cat(new Uint8Array([0x1c, 2, n, t.length >> 8, t.length & 0xff]), t);
  };
  const iim = cat(ds(80, "Jane Photographer"), ds(90, "Berlin"), ds(116, "(c) Jane"), ds(25, "holiday"));
  const size = iim.length;
  const res = cat(ascii("8BIM"), new Uint8Array([0x04, 0x04, 0, 0, size >>> 24, (size >> 16) & 255, (size >> 8) & 255, size & 255]), iim, size & 1 ? new Uint8Array([0]) : new Uint8Array(0));
  return cat(ascii("Photoshop 3.0\0"), res);
}

/** Minimal ICC-ish payload (only header/desc needed by the scanner). */
export function sampleIcc(): Uint8Array {
  const icc = new Uint8Array(200);
  const dv = new DataView(icc.buffer);
  dv.setUint32(0, 200);
  icc.set(ascii("acsp"), 36);
  dv.setUint32(128, 1);
  icc.set(ascii("desc"), 132);
  dv.setUint32(136, 144);
  dv.setUint32(140, 40);
  icc.set(ascii("desc"), 144);
  dv.setUint32(152, 9);
  icc.set(ascii("Test RGB"), 156);
  return icc;
}

/** Synthetic JPEG with structural segments; entropy data is fake but well-formed. */
export function syntheticJpeg(extra: Uint8Array[]): Uint8Array {
  const jfif = jpegSegment(0xe0, cat(ascii("JFIF\0"), new Uint8Array([1, 1, 0, 0, 1, 0, 1, 0, 0])));
  const dqt = jpegSegment(0xdb, new Uint8Array(65));
  const sof = jpegSegment(0xc0, new Uint8Array([8, 0, 16, 0, 32, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]));
  const dht = jpegSegment(0xc4, new Uint8Array(29));
  const sos = jpegSegment(0xda, new Uint8Array([3, 1, 0, 2, 0x11, 3, 0x11, 0, 0x3f, 0]));
  const entropy = new Uint8Array([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd0, 0x78]);
  return cat(new Uint8Array([0xff, 0xd8]), jfif, ...extra, dqt, sof, dht, sos, entropy, new Uint8Array([0xff, 0xd9]));
}

/* ------------------------------------------------------------------ PNG */

function crc32(data: Uint8Array): number {
  let c = ~0;
  for (const b of data) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  out.set(ascii(type), 4);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

export function syntheticPng(extra: Uint8Array[], colorType = 6): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, 4);
  dv.setUint32(4, 3);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return cat(
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    ...extra,
    pngChunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1])),
    pngChunk("IEND", new Uint8Array(0)),
  );
}

/* ----------------------------------------------------------------- WebP */

export function riffChunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.length & 1;
  const out = new Uint8Array(8 + data.length + pad);
  out.set(ascii(fourcc), 0);
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

export function syntheticWebp(chunks: Uint8Array[], flags: number): Uint8Array {
  const vp8x = new Uint8Array(10);
  vp8x[0] = flags;
  vp8x[4] = 3; // width-1
  vp8x[7] = 2; // height-1
  const body = cat(riffChunk("VP8X", vp8x), riffChunk("VP8L", new Uint8Array([0x2f, 3, 0x80, 0, 0x10, 1, 2, 3])), ...chunks);
  const header = cat(ascii("RIFF"), new Uint8Array(4), ascii("WEBP"));
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  return cat(header, body);
}

/* ------------------------------------------------------------------ GIF */

/** Two-frame 1×1 animated GIF with a comment and an XMP-ish application extension. */
export function animatedGif(withMeta: boolean): Uint8Array {
  const header = cat(ascii("GIF89a"), new Uint8Array([1, 0, 1, 0, 0x80, 0, 0]), new Uint8Array([0, 0, 0, 255, 255, 255]));
  const loop = cat(new Uint8Array([0x21, 0xff, 11]), ascii("NETSCAPE2.0"), new Uint8Array([3, 1, 0, 0, 0]));
  const gce = new Uint8Array([0x21, 0xf9, 4, 0, 10, 0, 0, 0]);
  const frame = new Uint8Array([0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0]);
  const comment = cat(new Uint8Array([0x21, 0xfe, 13]), ascii("Made by Jane!"), new Uint8Array([0]));
  const xmpText = ascii('<x:xmpmeta xmlns:x="adobe:ns:meta/"><dc:creator xmlns:dc="http://purl.org/dc/elements/1.1/">Jane</dc:creator></x:xmpmeta>');
  const magic = new Uint8Array(258);
  magic[0] = 1;
  for (let i = 1; i < 257; i++) magic[i] = 256 - i;
  magic[257] = 0;
  const xmp = cat(new Uint8Array([0x21, 0xff, 11]), ascii("XMP DataXMP"), xmpText, magic);
  return cat(header, loop, ...(withMeta ? [comment, xmp] : []), gce, frame, gce, frame, new Uint8Array([0x3b]));
}
