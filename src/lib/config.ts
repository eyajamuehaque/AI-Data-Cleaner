/**
 * Central, easily adjustable limits. All processing is local, so these exist
 * only to protect the user's device from running out of memory.
 */
export const LIMITS = {
  /** Maximum size of a single input file. */
  maxFileBytes: Number(process.env.NEXT_PUBLIC_MAX_FILE_MB ?? 100) * 1024 * 1024,
  /** Videos are never loaded into memory as a whole, so they may be much larger. */
  maxVideoBytes: 4 * 1024 ** 3,
  /** Maximum number of files in one session. */
  maxFiles: 200,
  /** Decoding beyond this pixel count is refused (≈ 1 GB of RGBA memory at 268 MP). */
  maxPixels: 150_000_000,
  /** Above this pixel count we warn users on mobile devices. */
  largePixelWarning: 40_000_000,
  /** Long edge of thumbnails. */
  thumbnailEdge: 360,
};

/** Number of images processed at the same time. */
export function processingConcurrency(): number {
  if (typeof navigator === "undefined") return 2;
  const cores = navigator.hardwareConcurrency || 2;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (mem !== undefined && mem <= 2) return 1;
  return Math.max(1, Math.min(3, Math.floor(cores / 2)));
}
