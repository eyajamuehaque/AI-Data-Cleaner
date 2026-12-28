import type { FieldCategory } from "./metadata";

export type VideoContainer = "mp4" | "webm";

export interface VideoField {
  label: string;
  value: string;
  category: FieldCategory;
  /** "keep" marks data that is deliberately, or unavoidably, left in the file. */
  action: "remove" | "keep";
}

export interface VideoReport {
  container: VideoContainer;
  /** Human readable format, e.g. "MOV". */
  formatLabel: string;
  mime: string;
  extension: string;
  fields: VideoField[];
  /** Explicit AI-generator statements found in metadata (never inferred from the picture). */
  aiDeclarations: string[];
  warnings: string[];
  durationSec?: number;
  width?: number;
  height?: number;
}

export interface VideoOptions {
  /** Also remove subtitle, text and chapter tracks (some drones store GPS there). */
  removeText: boolean;
}

export interface VideoCleanOutcome {
  blob: Blob;
  /** Report of the cleaned file, parsed again from scratch. */
  after: VideoReport;
  /** True when nothing that should have been removed is left. */
  passed: boolean;
}
