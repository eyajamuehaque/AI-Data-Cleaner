/**
 * Local image decoding. Never touches the network.
 *  - Native formats: createImageBitmap (works in workers), EXIF orientation applied.
 *  - TIFF: UTIF.js (pure JS, lazy-loaded) → ImageData.
 *  - HEIC/HEIF: native where the browser supports it (Safari), otherwise
 *    libheif compiled to WebAssembly via heic-to (lazy-loaded, main thread).
 *  - SVG: <img> element rasterisation (main thread only).
 */
import type { ImageFormat } from "@/types/image";

export class DecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DecodeError";
  }
}

export const WORKER_DECODABLE: ImageFormat[] = ["jpeg", "png", "webp", "gif", "bmp", "avif", "tiff"];

async function nativeBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch (e) {
    if (e instanceof TypeError) return createImageBitmap(blob); // old engines reject the option value
    throw e;
  }
}

async function decodeTiff(blob: Blob): Promise<ImageBitmap> {
  const UTIF = (await import("utif")).default;
  const buf = await blob.arrayBuffer();
  const ifds = UTIF.decode(buf);
  const page = ifds.find((i: { t256?: number[] }) => i.t256) ?? ifds[0];
  if (!page) throw new DecodeError("The TIFF file contains no decodable image.");
  UTIF.decodeImage(buf, page);
  const w = page.width as number;
  const h = page.height as number;
  if (!w || !h) throw new DecodeError("Unsupported TIFF compression or layout.");
  const rgba = UTIF.toRGBA8(page) as Uint8Array;
  const pixels = new Uint8ClampedArray(w * h * 4);
  pixels.set(rgba.subarray(0, w * h * 4));
  const data = new ImageData(pixels, w, h);
  return createImageBitmap(data);
}

/** Decode in any context that supports createImageBitmap (worker-safe formats). */
export async function decodeBitmap(blob: Blob, format: ImageFormat): Promise<ImageBitmap> {
  try {
    if (format === "tiff") {
      try {
        return await nativeBitmap(blob); // Safari decodes TIFF natively
      } catch {
        return await decodeTiff(blob);
      }
    }
    if (format === "heic" || format === "svg") {
      if (typeof document === "undefined") throw new DecodeError(`${format} must be decoded on the main thread.`);
      return format === "heic" ? await decodeHeic(blob) : await decodeSvg(blob);
    }
    return await nativeBitmap(blob);
  } catch (e) {
    if (e instanceof DecodeError) throw e;
    if (e instanceof RangeError) throw new DecodeError("Insufficient device memory to decode this image.");
    const what = format === "avif" ? "This browser cannot decode AVIF images." : "The image could not be decoded. The file may be damaged or use an unsupported variant.";
    throw new DecodeError(what);
  }
}

async function decodeHeic(blob: Blob): Promise<ImageBitmap> {
  try {
    return await nativeBitmap(new Blob([blob], { type: "image/heic" }));
  } catch {
    // Fall through to the WebAssembly decoder.
  }
  const { heicTo } = await import("heic-to/csp");
  try {
    return await heicTo({ blob, type: "bitmap" });
  } catch {
    throw new DecodeError("This HEIC/HEIF file could not be decoded locally.");
  }
}

async function decodeSvg(blob: Blob, fallbackSize?: { width: number; height: number }): Promise<ImageBitmap> {
  const url = URL.createObjectURL(new Blob([blob], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (!w || !h) {
      w = fallbackSize?.width ?? 1024;
      h = fallbackSize?.height ?? 1024;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w);
    canvas.height = Math.round(h);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new DecodeError("Unable to rasterise SVG.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const bmp = await createImageBitmap(canvas);
    canvas.width = canvas.height = 1;
    return bmp;
  } catch (e) {
    if (e instanceof DecodeError) throw e;
    throw new DecodeError("The SVG could not be rendered. It may reference external resources or be malformed.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
