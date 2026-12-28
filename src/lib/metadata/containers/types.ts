import type { ImageFormat } from "@/types/image";
import type { MetadataBlockKind } from "@/types/metadata";

export type ElementKind = MetadataBlockKind | "image" | "structure";

/** A raw structural element of a container (segment, chunk, box, block). */
export interface RawElement {
  id: string;
  label: string;
  kind: ElementKind;
  start: number;
  end: number;
}

export interface TextEntry {
  keyword: string;
  text?: string;
  /** zlib-compressed text that still needs inflating. */
  compressed?: Uint8Array;
  utf8: boolean;
}

export interface ContainerScan {
  format: ImageFormat;
  elements: RawElement[];
  /** TIFF-structured EXIF blocks (without the "Exif\0\0" prefix). */
  exif: Uint8Array[];
  xmp: string[];
  /** IPTC-IIM data streams. */
  iptc: Uint8Array[];
  /** Complete ICC profile, or compressed profile (PNG iCCP) flagged below. */
  icc: Uint8Array | null;
  iccCompressed?: boolean;
  c2pa: Uint8Array[];
  comments: string[];
  texts: TextEntry[];
  thumbnails: number;
  animated: boolean;
  frameCount?: number;
  hasAlpha: boolean | "unknown";
  width?: number;
  height?: number;
  /** True when the whole container was walked, so absence means "not found". */
  complete: boolean;
  /** Block kinds this format is able to carry at all. */
  supports: Set<MetadataBlockKind>;
  warnings: string[];
}

export interface StripPlan {
  /** Block kinds to drop entirely. */
  remove: Set<MetadataBlockKind>;
  /** Replacement EXIF (TIFF bytes) or null to drop EXIF. Undefined = keep untouched. */
  exif: Uint8Array | null | undefined;
}

export interface StripResult {
  bytes: Uint8Array;
  warnings: string[];
}

export function emptyScan(format: ImageFormat, supports: MetadataBlockKind[]): ContainerScan {
  return {
    format,
    elements: [],
    exif: [],
    xmp: [],
    iptc: [],
    icc: null,
    c2pa: [],
    comments: [],
    texts: [],
    thumbnails: 0,
    animated: false,
    hasAlpha: "unknown",
    complete: false,
    supports: new Set(supports),
    warnings: [],
  };
}
