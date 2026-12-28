import { describe, expect, it } from "vitest";
import { detectFormat, formatFromExtension } from "@/lib/utils/format-detection";
import { formatBytes } from "@/lib/utils/file-size";
import { outputName, uniqueNames, sanitizeName } from "@/lib/export/filenames";
import { targetDimensions } from "@/lib/export/dimensions";
import { encodeBmp, encodeTiff } from "@/lib/image/raw-encoders";
import { scanBmp } from "@/lib/metadata/containers/tiff-bmp";
import { parseTiff } from "@/lib/metadata/exif-tiff";
import { scanBytes } from "@/lib/metadata/pipeline";
import { animatedGif, ascii, cat, syntheticJpeg, syntheticPng, syntheticWebp } from "../helpers/builders";

describe("format detection by signature", () => {
  it("detects real signatures and ignores extensions", () => {
    expect(detectFormat(syntheticJpeg([]))).toBe("jpeg");
    expect(detectFormat(syntheticPng([]))).toBe("png");
    expect(detectFormat(syntheticWebp([], 0))).toBe("webp");
    expect(detectFormat(animatedGif(false))).toBe("gif");
    expect(detectFormat(ascii('<?xml version="1.0"?>\n<!-- c --><svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe("svg");
    expect(detectFormat(cat(new Uint8Array([0, 0, 0, 24]), ascii("ftypheic"), new Uint8Array(4), ascii("mif1heic")))).toBe("heic");
    expect(detectFormat(cat(new Uint8Array([0, 0, 0, 28]), ascii("ftypavif"), new Uint8Array(4), ascii("avifmif1miaf")))).toBe("avif");
    expect(detectFormat(ascii("%PDF-1.7 not an image"))).toBeNull();
    expect(detectFormat(ascii("<html><body>"))).toBeNull();
    expect(detectFormat(new Uint8Array([0x49, 0x49, 42, 0, 8, 0, 0, 0]))).toBe("tiff");
    expect(formatFromExtension("photo.JPEG")).toBe("jpeg");
  });
});

describe("helpers", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });

  it("builds safe, unique filenames", () => {
    expect(outputName("IMG_0001.HEIC", "jpg", "", 0, 1)).toBe("IMG_0001-cleaned.jpg");
    expect(outputName("a.png", "png", "holiday", 1, 3)).toBe("holiday-002.png");
    expect(sanitizeName('bad:/\\name?*"')).toBe("bad---name---");
    expect(uniqueNames(["a.png", "A.png", "a.png"])).toEqual(["a.png", "A-2.png", "a-3.png"]);
  });

  it("computes output dimensions", () => {
    const base = { customWidth: undefined, customHeight: undefined, keepAspect: true };
    expect(targetDimensions(4000, 3000, { ...base, resolution: "original" })).toEqual({ width: 4000, height: 3000 });
    expect(targetDimensions(4000, 3000, { ...base, resolution: "50" })).toEqual({ width: 2000, height: 1500 });
    expect(targetDimensions(4000, 3000, { ...base, resolution: "custom", customWidth: 1000 })).toEqual({ width: 1000, height: 750 });
    expect(targetDimensions(4000, 3000, { ...base, resolution: "custom", customWidth: 1000, customHeight: 1000, keepAspect: false })).toEqual({
      width: 1000,
      height: 1000,
    });
  });
});

describe("raw encoders", () => {
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 255, 255, 255, 255, 0]);

  it("writes a BMP that preserves alpha and has no metadata", async () => {
    const bmp = encodeBmp(rgba, 2, 2, true);
    expect(detectFormat(bmp)).toBe("bmp");
    const scan = scanBmp(bmp);
    expect(scan.width).toBe(2);
    expect(scan.icc).toBeNull();
    // First pixel (BGRA)
    const off = new DataView(bmp.buffer).getUint32(10, true);
    expect(Array.from(bmp.subarray(off, off + 4))).toEqual([0, 0, 255, 255]);
  });

  it("writes an uncompressed TIFF with only structural tags", async () => {
    const tif = encodeTiff(rgba, 2, 2, true);
    expect(detectFormat(tif)).toBe("tiff");
    const t = parseTiff(tif)!;
    expect(t.ifd0.find((e) => e.tag === 338)).toBeTruthy(); // alpha
    const { report } = await scanBytes(tif, "tiff");
    expect(report.fields.length).toBe(0);
    expect(report.blocks.exif.status).toBe("not-found");
  });
});
