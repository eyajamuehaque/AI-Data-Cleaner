/**
 * Draw a decoded image onto a canvas (OffscreenCanvas in workers, a regular
 * canvas on the main thread) and encode it. Canvas output never contains
 * EXIF/XMP/IPTC, but it is converted to sRGB and loses animation.
 */
import { encodeBmp, encodeTiff, hasTransparency } from "./raw-encoders";

export type EncodeTarget = "png" | "jpeg" | "webp" | "avif" | "bmp" | "tiff";

export const TARGET_MIME: Record<EncodeTarget, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  bmp: "image/bmp",
  tiff: "image/tiff",
};

export interface RenderOptions {
  width: number;
  height: number;
  target: EncodeTarget;
  /** 0–1, used by JPEG/WebP/AVIF. */
  quality: number;
  /** CSS color, or null to keep transparency (where the target supports it). */
  background: string | null;
}

export interface RenderResult {
  blob: Blob;
  /** Whether the rendered pixels contained transparency before any flattening. */
  flattenedTransparency: boolean;
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type AnyContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export class CanvasLimitError extends Error {
  constructor(width: number, height: number) {
    super(
      `This browser could not allocate a ${width}×${height} canvas. The image may exceed the device's canvas size limit (about 16.7 megapixels on many iPhones and iPads). Choose a smaller output resolution.`,
    );
    this.name = "CanvasLimitError";
  }
}

export class EncoderUnsupportedError extends Error {
  constructor(target: string) {
    super(`This browser cannot encode ${target.toUpperCase()} images. Choose another output format.`);
    this.name = "EncoderUnsupportedError";
  }
}

function createCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") {
    try {
      return new OffscreenCanvas(width, height);
    } catch {
      throw new CanvasLimitError(width, height);
    }
  }
  if (typeof document === "undefined") throw new Error("No canvas implementation available.");
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

async function canvasToBlob(canvas: AnyCanvas, mime: string, quality: number): Promise<Blob | null> {
  if ("convertToBlob" in canvas) {
    try {
      return await canvas.convertToBlob({ type: mime, quality });
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => (canvas as HTMLCanvasElement).toBlob(resolve, mime, quality));
}

function releaseCanvas(canvas: AnyCanvas) {
  // Shrinking the canvas frees its backing store promptly (important on iOS).
  canvas.width = 1;
  canvas.height = 1;
}

export async function renderImage(source: CanvasImageSource, opts: RenderOptions): Promise<RenderResult> {
  const { width, height, target } = opts;
  if (!(width > 0 && height > 0)) throw new Error("Invalid output dimensions.");
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d", { alpha: true, willReadFrequently: target === "bmp" || target === "tiff" }) as AnyContext | null;
  if (!ctx) throw new CanvasLimitError(width, height);
  try {
    const opaqueTarget = target === "jpeg";
    const background = opaqueTarget ? opts.background ?? "#ffffff" : opts.background;
    let flattenedTransparency = false;
    if (background) {
      // Detect transparency first so we can warn about flattening.
      ctx.drawImage(source, 0, 0, width, height);
      flattenedTransparency = sampleTransparency(ctx, width, height);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, width, height);

    let blob: Blob | null;
    if (target === "bmp" || target === "tiff") {
      let data: ImageData;
      try {
        data = ctx.getImageData(0, 0, width, height);
      } catch {
        throw new CanvasLimitError(width, height);
      }
      const keepAlpha = !background;
      const bytes = target === "bmp" ? encodeBmp(data.data, width, height, keepAlpha) : encodeTiff(data.data, width, height, keepAlpha);
      blob = new Blob([bytes.buffer as ArrayBuffer], { type: TARGET_MIME[target] });
    } else {
      blob = await canvasToBlob(canvas, TARGET_MIME[target], opts.quality);
      if (!blob) throw new CanvasLimitError(width, height);
      if (blob.type !== TARGET_MIME[target]) throw new EncoderUnsupportedError(target);
    }
    return { blob, flattenedTransparency };
  } finally {
    releaseCanvas(canvas);
  }
}

/** Cheap transparency probe using a downscaled copy. */
function sampleTransparency(ctx: AnyContext, width: number, height: number): boolean {
  try {
    const step = Math.max(1, Math.floor(Math.max(width, height) / 512));
    if (step === 1 && width * height <= 4_000_000) return hasTransparency(ctx.getImageData(0, 0, width, height).data);
    const rows = Math.min(height, 512);
    for (let r = 0; r < rows; r++) {
      const y = Math.floor((r * height) / rows);
      const line = ctx.getImageData(0, y, width, 1).data;
      for (let i = 3; i < line.length; i += 4 * step) if (line[i] !== 255) return true;
    }
    return false;
  } catch {
    return false;
  }
}

const encoderSupport = new Map<EncodeTarget, boolean>();

/** Feature-detect native encoders (main thread). BMP/TIFF are always available. */
export async function canEncode(target: EncodeTarget): Promise<boolean> {
  if (target === "bmp" || target === "tiff" || target === "png" || target === "jpeg") return true;
  const cached = encoderSupport.get(target);
  if (cached !== undefined) return cached;
  let ok = false;
  try {
    const c = createCanvas(2, 2);
    const ctx = c.getContext("2d") as AnyContext | null;
    if (ctx) {
      ctx.fillStyle = "#f00";
      ctx.fillRect(0, 0, 2, 2);
      const blob = await canvasToBlob(c, TARGET_MIME[target], 0.8);
      ok = !!blob && blob.type === TARGET_MIME[target];
    }
  } catch {
    ok = false;
  }
  encoderSupport.set(target, ok);
  return ok;
}

/** Fit (w,h) into a box with the given long edge, never upscaling. */
export function fitWithin(w: number, h: number, edge: number): { width: number; height: number } {
  const scale = Math.min(1, edge / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}
