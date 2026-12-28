import type { ImageFormat } from "./image";

/**
 * Kinds of embedded metadata AI Data Cleaner can recognise inside image containers.
 */
export type MetadataBlockKind =
  | "exif"
  | "gps"
  | "xmp"
  | "iptc"
  | "icc"
  | "c2pa"
  | "comment"
  | "text"
  | "thumbnail"
  | "makernote"
  | "other";

/**
 * The honest state of a metadata block.
 * - detected:      present in the file
 * - not-found:     the container was fully inspected and the block is absent
 * - not-supported: this format cannot carry / AI Data Cleaner cannot read this block
 * - not-inspected: we did not (or could not) inspect for this block
 */
export type BlockStatus = "detected" | "not-found" | "not-supported" | "not-inspected";

export interface BlockSummary {
  status: BlockStatus;
  /** Total bytes occupied by this block in the file, when known. */
  bytes?: number;
  /** Number of fields/segments/chunks. */
  count?: number;
  note?: string;
}

export type FieldCategory =
  | "personal"
  | "camera"
  | "software"
  | "location"
  | "creation"
  | "provenance"
  | "technical";

export type FieldSource =
  | "EXIF"
  | "GPS"
  | "XMP"
  | "IPTC"
  | "ICC"
  | "PNG text"
  | "Comment"
  | "C2PA"
  | "SVG"
  | "Container";

export interface MetadataField {
  key: string;
  label: string;
  value: string;
  category: FieldCategory;
  source: FieldSource;
}

/** One raw structural element (JPEG segment, PNG chunk, RIFF chunk ...). */
export interface ContainerElement {
  id: string;
  label: string;
  bytes: number;
  kind: MetadataBlockKind | "image" | "structure";
}

export interface MetadataReport {
  format: ImageFormat;
  blocks: Record<MetadataBlockKind, BlockSummary>;
  fields: MetadataField[];
  elements: ContainerElement[];
  /** Explicit AI-generator statements found in metadata (never inferred from pixels). */
  aiDeclarations: string[];
  warnings: string[];
  /** Orientation value from EXIF (1-8) if present. */
  orientation?: number;
}

export type CleanMode = "standard" | "advanced";

export interface CleaningOptions {
  mode: CleanMode;
  removeGps: boolean;
  removeCamera: boolean;
  removeSoftware: boolean;
  removeDateTime: boolean;
  removeCreator: boolean;
  /** Remove all remaining EXIF tags not covered by the categories above. */
  removeOtherExif: boolean;
  removeXmp: boolean;
  removeIptc: boolean;
  removeC2pa: boolean;
  removeComments: boolean;
  removeIcc: boolean;
  /** Vendor/application blocks, private chunks, data after the end of the image. */
  removeOther: boolean;
  /** Format used when the original format cannot be written by the browser. */
  fallbackFormat: "png" | "jpeg";
}

export type VerificationStatus =
  | "removed"
  | "preserved"
  | "remaining"
  | "not-present"
  | "not-inspected";

export interface VerificationItem {
  id: string;
  label: string;
  status: VerificationStatus;
  detail?: string;
}

export interface VerificationReport {
  /** True when nothing the user asked to remove was found in the output. */
  passed: boolean;
  items: VerificationItem[];
  remainingFields: MetadataField[];
  checkedAt: number;
}
