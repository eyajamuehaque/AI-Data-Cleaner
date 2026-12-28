/**
 * Image format identifiers detected from the actual file signature
 * (never from the file extension alone).
 */
export type ImageFormat =
  | "jpeg"
  | "png"
  | "webp"
  | "gif"
  | "bmp"
  | "tiff"
  | "avif"
  | "heic"
  | "svg";

export interface FormatInfo {
  format: ImageFormat;
  label: string;
  mime: string;
  extension: string;
}

/** Lifecycle stages for an uploaded image. Each stage reflects real work. */
export type ProcessingStage =
  | "queued"
  | "reading"
  | "scanning"
  | "scanned"
  | "cleaning"
  | "verifying"
  | "cleaned"
  | "failed";

export interface ImageFlags {
  animated: boolean;
  hasAlpha: boolean | "unknown";
  frameCount?: number;
}

/** Pixel output of the cleaning step. */
export interface CleanedImage {
  blob: Blob;
  url: string;
  /** Displayable rendering of the cleaned file when browsers can't show its format (e.g. TIFF). */
  previewUrl?: string;
  format: ImageFormat;
  width: number;
  height: number;
  /** How the clean was achieved. */
  method: "lossless-strip" | "re-encode";
  notes: string[];
}

export interface UploadedImage {
  id: string;
  file: File;
  name: string;
  size: number;
  format: ImageFormat;
  stage: ProcessingStage;
  error?: string;
  /** Small preview image (object URL), generated locally. */
  thumbUrl?: string;
  /** Full-size displayable version of the original (object URL). */
  displayUrl?: string;
  width?: number;
  height?: number;
  flags?: ImageFlags;
  report?: import("./metadata").MetadataReport;
  cleaned?: CleanedImage;
  verification?: import("./metadata").VerificationReport;
  selected: boolean;
}
