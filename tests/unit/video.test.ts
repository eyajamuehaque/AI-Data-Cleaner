import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cleanVideo, scanVideo } from "@/lib/video";
import { ascii, cat } from "../helpers/builders";

const KEEP = { removeText: false };
const ALL = { removeText: true };

const u32 = (...v: number[]) => cat(...v.map((n) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255])));
const box = (type: string, ...parts: Uint8Array[]) => {
  const body = cat(...parts);
  return cat(u32(body.length + 8), ascii(type), body);
};
const blobOf = (...parts: Uint8Array[]) => new Blob([cat(...parts).slice().buffer as ArrayBuffer]);
const textOf = async (b: Blob) => Buffer.from(await b.arrayBuffer()).toString("latin1");
const fixture = async (name: string) => new Blob([await readFile(path.join(__dirname, "../fixtures", name))]);

const FTYP = box("ftyp", ascii("isom"), u32(512), ascii("isom"));
const PICTURE = ascii("PICTUREDATA-0123");
const GPS = ascii("GPS5 52.5200 13.4050");

function trak(id: number, handler: string, offset: number, size: number) {
  return box(
    "trak",
    box("tkhd", u32(0, 0, 0, id), new Uint8Array(60), u32(320 << 16, 240 << 16)),
    box(
      "mdia",
      box("hdlr", u32(0, 0), ascii(handler), u32(0, 0, 0), ascii("Maker\0")),
      box("minf", box("stbl", box("stsd", u32(0, 0)), box("stsc", u32(0, 1, 1, 1, 1)), box("stsz", u32(0, size, 1)), box("stco", u32(0, 1, offset)))),
    ),
  );
}

/** Action-camera style file: picture samples followed by a GPS data track in the same mdat. */
function actionCam(gpsOffsetInMdat = PICTURE.length) {
  const data = FTYP.length + 8;
  const moov = box("moov", box("mvhd", u32(0, 3_700_000_000, 0, 1000, 5000), new Uint8Array(80)), trak(1, "vide", data, PICTURE.length), trak(2, "meta", data + gpsOffsetInMdat, GPS.length));
  return [FTYP, box("mdat", PICTURE, GPS), moov];
}

describe("video metadata", () => {
  it("cleans a real MP4 in place and keeps subtitles unless asked", async () => {
    const src = await fixture("video-with-gps.mp4");
    const report = await scanVideo(src, KEEP);
    expect(report).toMatchObject({ formatLabel: "MP4", width: 320, height: 240, durationSec: 2 });
    expect(report.fields.find((f) => f.label === "GPS location")?.value).toContain("52.5");
    expect(report.fields.find((f) => f.label === "Date created")?.value).toBe("2026-05-01 10:00:00 UTC");
    expect(report.fields.some((f) => f.label === "Subtitle / text track" && f.action === "keep")).toBe(true);
    expect(report.warnings).toHaveLength(1);

    const kept = await cleanVideo(src, KEEP);
    expect(kept.passed).toBe(true);
    expect(kept.blob.size).toBe(src.size);
    const text = await textOf(kept.blob);
    for (const secret of ["Secret", "Jane", "VideoHandler", "Lavf"]) expect(text).not.toContain(secret);
    expect(text).toContain("GPS(52.5200");

    const all = await cleanVideo(src, ALL);
    expect(all.passed).toBe(true);
    expect(await textOf(all.blob)).not.toContain("GPS(52.5200");
  });

  it("cleans a real WebM in place", async () => {
    const src = await fixture("video.webm");
    const { blob, passed, after } = await cleanVideo(src, KEEP);
    expect(passed).toBe(true);
    expect(after.formatLabel).toBe("WebM");
    expect(blob.size).toBe(src.size);
    const text = await textOf(blob);
    for (const secret of ["Secret", "Jane", "iPhone", "+52.5200", "Lavf"]) expect(text).not.toContain(secret);
  });

  it("erases the samples of a GPS data track, not just its index entry", async () => {
    const { blob, passed } = await cleanVideo(blobOf(...actionCam()), KEEP);
    expect(passed).toBe(true);
    const text = await textOf(blob);
    expect(text).toContain("PICTUREDATA-0123");
    expect(text).not.toContain("GPS5");
    expect(text).not.toContain("Maker");
  });

  it("refuses to erase data shared with the picture", async () => {
    await expect(cleanVideo(blobOf(...actionCam(PICTURE.length - 4)), KEEP)).rejects.toThrow(/overlaps/);
  });

  it("removes XMP, C2PA, vendor boxes, leftovers and trailing data", async () => {
    const xmpId = new Uint8Array([0xbe, 0x7a, 0xcf, 0xcb, 0x97, 0xa9, 0x42, 0xe8, 0x9c, 0x71, 0x99, 0x94, 0x91, 0xe3, 0xaf, 0xac]);
    const c2paId = new Uint8Array([0xd8, 0xfe, 0xc3, 0xd6, 0x1b, 0x0e, 0x48, 0x3c, 0x92, 0x97, 0x58, 0x28, 0x87, 0x7e, 0xc4, 0x81]);
    const src = blobOf(
      ...actionCam(),
      box("uuid", xmpId, ascii('<x:xmpmeta><rdf:Description dc:creator="Jane"/></x:xmpmeta>')),
      box("uuid", c2paId, ascii("jumb c2pa trainedAlgorithmicMedia")),
      box("free", ascii("old secret")),
      box("sefd", ascii("phone data")),
      ascii("\0\0\0\0trailing secret"),
    );
    const report = await scanVideo(src, KEEP);
    expect(report.aiDeclarations).toHaveLength(1);
    const { blob, passed } = await cleanVideo(src, KEEP);
    expect(passed).toBe(true);
    const text = await textOf(blob);
    for (const secret of ["Jane", "c2pa", "secret", "phone data"]) expect(text).not.toContain(secret);
    expect(text).toContain("PICTUREDATA-0123");
  });

  it("rejects damaged and unsupported files", async () => {
    for (const name of ["video-with-gps.mp4", "video.webm"]) {
      const src = await fixture(name);
      await expect(scanVideo(src.slice(0, src.size - 2000), KEEP)).rejects.toThrow(/incomplete or damaged/);
    }
    await expect(scanVideo(await fixture("photo-with-gps.jpg"), KEEP)).rejects.toThrow(/Not a supported video/);
    await expect(scanVideo(new Blob([]), KEEP)).rejects.toThrow(/empty/);
  });
});
