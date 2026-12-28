export type ExportFormat =
  | "original"
  | "png"
  | "jpeg"
  | "webp"
  | "avif"
  | "bmp"
  | "tiff"
  | "pdf";

export type ResolutionPreset = "original" | "75" | "50" | "25" | "custom";

export type BackgroundMode = "transparent" | "white" | "custom";

export type PdfPageSize = "a4" | "a3" | "letter" | "fit";
export type PdfOrientation = "portrait" | "landscape";
export type PdfFit = "fit" | "fill" | "original";

export interface PdfSettings {
  pageSize: PdfPageSize;
  orientation: PdfOrientation;
  fit: PdfFit;
  /** Margin in millimetres. */
  margin: number;
  /** One PDF for all images (true) or one PDF per image. */
  combine: boolean;
}

export interface ExportSettings {
  format: ExportFormat;
  /** 0.1 – 1 */
  quality: number;
  resolution: ResolutionPreset;
  customWidth?: number;
  customHeight?: number;
  keepAspect: boolean;
  background: BackgroundMode;
  backgroundColor: string;
  /** Optional base name. Empty means "<original>-cleaned". */
  baseName: string;
  pdf: PdfSettings;
}

export interface ExportResult {
  id: string;
  filename: string;
  blob: Blob;
  notes: string[];
}

export interface ExportFailure {
  id: string;
  name: string;
  error: string;
}
