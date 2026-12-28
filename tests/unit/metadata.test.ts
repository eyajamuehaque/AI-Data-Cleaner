import { describe, expect, it } from "vitest";
import { STANDARD_OPTIONS } from "@/lib/metadata/metadata-cleaner";
import { parseTiff, rebuildExif, gpsPosition, getOrientation } from "@/lib/metadata/exif-tiff";
import { cleanImageBytes, scanBytes, verifyBytes } from "@/lib/metadata/pipeline";
import { flattenXmp, xmpFields, iptcFields, parseIrb } from "@/lib/metadata/payload-parsers";
import type { CleaningOptions } from "@/types/metadata";
import type { IndependentCheck } from "@/lib/metadata/metadata-verifier";
import {
  SAMPLE_XMP,
  animatedGif,
  ascii,
  buildTiff,
  cat,
  jpegSegment,
  pngChunk,
  riffChunk,
  sampleApp13,
  sampleExif,
  sampleIcc,
  syntheticJpeg,
  syntheticPng,
  syntheticWebp,
} from "../helpers/builders";

const noIndependent: IndependentCheck = async () => null;

function richJpeg(orientation = 6) {
  const exif = jpegSegment(0xe1, cat(ascii("Exif\0\0"), sampleExif({ orientation })));
  const xmp = jpegSegment(0xe1, cat(ascii("http://ns.adobe.com/xap/1.0/\0"), ascii(SAMPLE_XMP)));
  const icc = jpegSegment(0xe2, cat(ascii("ICC_PROFILE\0"), new Uint8Array([1, 1]), sampleIcc()));
  const iptc = jpegSegment(0xed, sampleApp13());
  const c2pa = jpegSegment(0xeb, cat(ascii("JP"), new Uint8Array([0, 1, 0, 0, 0, 1]), new Uint8Array([0, 0, 0, 40]), ascii("jumb"), ascii("....c2pa....trainedAlgorithmicMedia")));
  const com = jpegSegment(0xfe, ascii("Shot at grandma's house"));
  const adobe = jpegSegment(0xee, cat(ascii("Adobe"), new Uint8Array([0, 100, 0, 0, 0, 0, 1])));
  return syntheticJpeg([exif, xmp, icc, iptc, c2pa, com, adobe]);
}

describe("EXIF parsing and rebuilding", () => {
  it("parses every IFD and GPS position, little and big endian", () => {
    for (const little of [true, false]) {
      const t = parseTiff(sampleExif({ little }))!;
      expect(t).not.toBeNull();
      expect(t.little).toBe(little);
      expect(t.ifd0.find((e) => e.tag === 0x010f)).toBeTruthy();
      expect(t.exif.length).toBe(4);
      expect(t.gps.length).toBe(4);
      expect(t.ifd1.length).toBeGreaterThan(0);
      const pos = gpsPosition(t)!;
      expect(pos.lat).toBeCloseTo(52 + 31 / 60 + 12 / 3600, 5);
      expect(pos.lon).toBeCloseTo(13 + 24 / 60 + 36 / 3600, 5);
      expect(getOrientation(t)).toBe(6);
    }
  });

  it("rebuilds keeping only selected categories, always dropping thumbnail and MakerNote", () => {
    const t = parseTiff(sampleExif())!;
    const r = rebuildExif(t, { gps: true, camera: false, software: true, creation: true, personal: true, technical: true });
    const out = parseTiff(r.tiff!)!;
    const tags = [...out.ifd0, ...out.exif].map((e) => e.tag);
    expect(tags).toContain(0x010f); // Make kept
    expect(tags).toContain(0xa431); // serial (camera) kept
    expect(tags).toContain(0x0112); // orientation kept
    expect(tags).not.toContain(0x927c); // MakerNote dropped
    expect(tags).not.toContain(0x0131); // software dropped
    expect(tags).not.toContain(0x013b); // artist dropped
    expect(out.gps.length).toBe(0);
    expect(out.ifd1.length).toBe(0);
  });

  it("standard removal keeps only a non-default orientation", () => {
    const all = { gps: true, camera: true, software: true, creation: true, personal: true, technical: true };
    const r6 = rebuildExif(parseTiff(sampleExif({ orientation: 6 }))!, all);
    expect(r6.onlyOrientation).toBe(true);
    const out = parseTiff(r6.tiff!)!;
    expect(out.ifd0.map((e) => e.tag)).toEqual([0x0112]);
    const r1 = rebuildExif(parseTiff(sampleExif({ orientation: 1 }))!, all);
    expect(r1.tiff).toBeNull();
  });

  it("rejects garbage without throwing", () => {
    expect(parseTiff(new Uint8Array([1, 2, 3]))).toBeNull();
    const broken = sampleExif();
    broken.fill(0xff, 10, 40);
    expect(() => parseTiff(broken)).not.toThrow();
  });
});

describe("JPEG", () => {
  it("reports every metadata block with real values", async () => {
    const { report, flags } = await scanBytes(richJpeg(), "jpeg");
    expect(report.blocks.exif.status).toBe("detected");
    expect(report.blocks.gps.status).toBe("detected");
    expect(report.blocks.xmp.status).toBe("detected");
    expect(report.blocks.iptc.status).toBe("detected");
    expect(report.blocks.icc.status).toBe("detected");
    expect(report.blocks.c2pa.status).toBe("detected");
    expect(report.blocks.comment.status).toBe("detected");
    expect(report.blocks.thumbnail.status).toBe("detected");
    expect(report.blocks.makernote.status).toBe("detected");
    expect(report.blocks.text.status).toBe("not-supported");
    expect(flags.hasAlpha).toBe(false);
    const byKey = (k: string) => report.fields.find((f) => f.key === k)?.value;
    expect(byKey("exif:271")).toBe("TestCam");
    expect(byKey("gps:position")).toMatch(/^52\.52/);
    expect(report.fields.some((f) => f.source === "IPTC" && f.value === "Berlin" && f.category === "location")).toBe(true);
    expect(report.aiDeclarations.join(" ")).toMatch(/trainedAlgorithmicMedia/);
    expect(report.aiDeclarations.join(" ")).toMatch(/Firefly/);
    expect(report.orientation).toBe(6);
  });

  it("standard clean strips metadata losslessly and verification passes", async () => {
    const input = richJpeg();
    const { report } = await scanBytes(input, "jpeg");
    const outcome = await cleanImageBytes(input, "jpeg", STANDARD_OPTIONS);
    expect(outcome.kind).toBe("bytes");
    if (outcome.kind !== "bytes") return;
    const out = outcome.bytes;
    // Image data (SOS..EOI) copied verbatim.
    const sosIn = input.lastIndexOf(0xda) - 1;
    const tailIn = input.subarray(sosIn);
    const tailOut = out.subarray(out.length - tailIn.length);
    expect(Array.from(tailOut)).toEqual(Array.from(tailIn));
    const after = await scanBytes(out, "jpeg");
    for (const k of ["xmp", "iptc", "c2pa", "comment", "thumbnail", "makernote", "gps"] as const) {
      expect(after.report.blocks[k].status, k).toBe("not-found");
    }
    expect(after.report.blocks.icc.status).toBe("detected"); // ICC kept by default
    expect(after.report.orientation).toBe(6);
    expect(after.report.fields.filter((f) => f.source === "EXIF").map((f) => f.key)).toEqual(["exif:274"]);
    // APP14 Adobe must survive (needed for decoding).
    expect(after.report.elements.some((e) => e.label.includes("APP14"))).toBe(true);
    const v = await verifyBytes(out, "jpeg", STANDARD_OPTIONS, report, false, noIndependent);
    expect(v.passed).toBe(true);
    expect(v.items.find((i) => i.id === "location")?.status).toBe("removed");
    expect(v.items.find((i) => i.id === "block-exif")?.status).toBe("preserved");
  });

  it("advanced clean: remove GPS only but keep XMP → verifier reports GPS still present in XMP", async () => {
    const input = richJpeg();
    const { report } = await scanBytes(input, "jpeg");
    const opts: CleaningOptions = {
      ...STANDARD_OPTIONS,
      mode: "advanced",
      removeCamera: false,
      removeSoftware: false,
      removeDateTime: false,
      removeCreator: false,
      removeOtherExif: false,
      removeXmp: false,
      removeIptc: false,
    };
    const outcome = await cleanImageBytes(input, "jpeg", opts);
    if (outcome.kind !== "bytes") throw new Error("expected bytes");
    const after = await scanBytes(outcome.bytes, "jpeg");
    expect(after.report.fields.find((f) => f.key === "exif:271")?.value).toBe("TestCam");
    expect(after.report.fields.some((f) => f.source === "GPS")).toBe(false);
    const v = await verifyBytes(outcome.bytes, "jpeg", opts, report, false, noIndependent);
    expect(v.passed).toBe(false);
    const loc = v.items.find((i) => i.id === "location")!;
    expect(loc.status).toBe("remaining");
    expect(loc.detail).toMatch(/XMP|IPTC/);
  });

  it("handles a JPEG without metadata (no-op) and a truncated JPEG", async () => {
    const plain = syntheticJpeg([]);
    const out = await cleanImageBytes(plain, "jpeg", STANDARD_OPTIONS);
    if (out.kind !== "bytes") throw new Error();
    expect(out.bytes.length).toBe(plain.length);
    const truncated = richJpeg().subarray(0, 300);
    await expect(scanBytes(truncated, "jpeg")).resolves.toBeTruthy();
  });

  it("removes trailing data after EOI", async () => {
    const withTrailer = cat(syntheticJpeg([]), ascii("SEFH vendor trailer with secrets"));
    const { report } = await scanBytes(withTrailer, "jpeg");
    expect(report.blocks.other.status).toBe("detected");
    const out = await cleanImageBytes(withTrailer, "jpeg", STANDARD_OPTIONS);
    if (out.kind !== "bytes") throw new Error();
    expect(out.bytes.length).toBe(syntheticJpeg([]).length);
  });
});

describe("PNG", () => {
  const png = () =>
    syntheticPng([
      pngChunk("eXIf", sampleExif({ orientation: 1 })),
      pngChunk("tEXt", cat(ascii("parameters\0"), ascii("a cat, Steps: 20, Sampler: Euler"))),
      pngChunk("tEXt", cat(ascii("Author\0"), ascii("Jane"))),
      pngChunk("iTXt", cat(ascii("XML:com.adobe.xmp\0"), new Uint8Array([0, 0]), ascii("\0\0"), ascii(SAMPLE_XMP))),
      pngChunk("tIME", new Uint8Array([7, 232, 5, 1, 10, 11, 12])),
      pngChunk("caBX", ascii("jumb c2pa manifest")),
      pngChunk("iDOT", new Uint8Array(28)),
      pngChunk("pHYs", new Uint8Array([0, 0, 11, 19, 0, 0, 11, 19, 1])),
    ]);

  it("scans text chunks, XMP, EXIF, C2PA and alpha", async () => {
    const { report, flags } = await scanBytes(png(), "png");
    expect(flags.hasAlpha).toBe(true);
    expect(report.blocks.text.status).toBe("detected");
    expect(report.blocks.exif.status).toBe("detected");
    expect(report.blocks.xmp.status).toBe("detected");
    expect(report.blocks.c2pa.status).toBe("detected");
    expect(report.blocks.iptc.status).toBe("not-supported");
    expect(report.aiDeclarations.some((a) => a.includes("parameters"))).toBe(true);
  });

  it("strips metadata, keeps image/structure chunks byte-identical, verifies", async () => {
    const input = png();
    const { report } = await scanBytes(input, "png");
    const outcome = await cleanImageBytes(input, "png", STANDARD_OPTIONS);
    if (outcome.kind !== "bytes") throw new Error();
    const after = await scanBytes(outcome.bytes, "png");
    const labels = after.report.elements.map((e) => e.label);
    expect(labels.some((l) => l.startsWith("IDAT"))).toBe(true);
    expect(labels.some((l) => l.startsWith("pHYs"))).toBe(true);
    expect(after.report.fields.length).toBe(0);
    const v = await verifyBytes(outcome.bytes, "png", STANDARD_OPTIONS, report, false, noIndependent);
    expect(v.passed).toBe(true);
  });
});

describe("WebP", () => {
  it("strips EXIF/XMP and clears VP8X flags", async () => {
    const input = syntheticWebp([riffChunk("EXIF", sampleExif({ orientation: 1 })), riffChunk("XMP ", ascii(SAMPLE_XMP))], 0x08 | 0x04 | 0x10);
    const { report, flags } = await scanBytes(input, "webp");
    expect(report.blocks.exif.status).toBe("detected");
    expect(report.blocks.xmp.status).toBe("detected");
    expect(flags.hasAlpha).toBe(true);
    const outcome = await cleanImageBytes(input, "webp", STANDARD_OPTIONS);
    if (outcome.kind !== "bytes") throw new Error();
    const out = outcome.bytes;
    expect(new DataView(out.buffer, out.byteOffset).getUint32(4, true)).toBe(out.length - 8);
    const vp8xFlags = out[20];
    expect(vp8xFlags & 0x08).toBe(0);
    expect(vp8xFlags & 0x04).toBe(0);
    expect(vp8xFlags & 0x10).toBe(0x10); // alpha flag untouched
    const after = await scanBytes(out, "webp");
    expect(after.report.blocks.exif.status).toBe("not-found");
    expect(after.report.blocks.xmp.status).toBe("not-found");
  });
});

describe("GIF", () => {
  it("removes comments and XMP but keeps every frame and the loop extension", async () => {
    const input = animatedGif(true);
    const { report, flags } = await scanBytes(input, "gif");
    expect(flags.animated).toBe(true);
    expect(flags.frameCount).toBe(2);
    expect(report.blocks.comment.status).toBe("detected");
    expect(report.blocks.xmp.status).toBe("detected");
    expect(report.blocks.exif.status).toBe("not-supported");
    const outcome = await cleanImageBytes(input, "gif", STANDARD_OPTIONS);
    if (outcome.kind !== "bytes") throw new Error();
    expect(Array.from(outcome.bytes)).toEqual(Array.from(animatedGif(false)));
    const after = await scanBytes(outcome.bytes, "gif");
    expect(after.flags.frameCount).toBe(2);
  });
});

describe("Payload parsers", () => {
  it("flattens XMP attributes and nested lists", () => {
    const props = Object.fromEntries(flattenXmp(SAMPLE_XMP).map((p) => [p.key, p.values]));
    expect(props["dc:creator"]).toEqual(["Jane Photographer"]);
    expect(props["xmp:CreatorTool"]).toEqual(["Adobe Firefly"]);
    const { fields } = xmpFields(SAMPLE_XMP);
    expect(fields.find((f) => f.key === "xmp:exif:GPSLatitude")?.category).toBe("location");
  });

  it("parses IPTC from Photoshop resources", () => {
    const res = parseIrb(sampleApp13().subarray(14));
    expect(res[0].id).toBe(0x0404);
    const f = iptcFields(res[0].data);
    expect(f.find((x) => x.label.startsWith("By-line"))?.value).toBe("Jane Photographer");
  });

  it("builds sane TIFF fixtures", () => {
    const t = buildTiff({ ifd0: [{ tag: 0x0131, v: { type: 2, value: "X" } }] });
    expect(parseTiff(t)?.ifd0.length).toBe(1);
  });
});
