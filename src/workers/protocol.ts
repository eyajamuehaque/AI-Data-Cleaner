import type { ImageFormat } from "@/types/image";
import type { CleaningOptions, MetadataReport, VerificationReport } from "@/types/metadata";
import type { VideoCleanOutcome, VideoOptions, VideoReport } from "@/types/video";
import type { RenderOptions } from "@/lib/image/render";
import type { ScanResult } from "@/lib/metadata/pipeline";
import type { CleanOutcome } from "@/lib/metadata/metadata-cleaner";

/** Requests understood by processing.worker.ts. Image data never leaves the device. */
export type WorkerRequest =
  | { op: "warm" }
  | { op: "scan"; file: Blob; format: ImageFormat }
  | { op: "clean"; file: Blob; format: ImageFormat; options: CleaningOptions }
  | { op: "verify"; file: Blob; format: ImageFormat; options: CleaningOptions; original: MetadataReport; reencoded: boolean }
  | { op: "render"; source: Blob | ImageBitmap; format: ImageFormat; opts: RenderOptions; fit?: number }
  | { op: "probe"; source: Blob | ImageBitmap; format: ImageFormat; thumbEdge: number; displayEdge?: number }
  | { op: "video-scan"; file: Blob; options: VideoOptions }
  | { op: "video-clean"; file: Blob; options: VideoOptions };

export interface ProbeResult {
  width: number;
  height: number;
  thumb: Blob;
  display?: Blob;
}

export type WorkerResponseMap = {
  warm: null;
  scan: ScanResult;
  clean: CleanOutcome;
  verify: VerificationReport;
  render: { blob: Blob; flattenedTransparency: boolean; width: number; height: number };
  probe: ProbeResult;
  "video-scan": VideoReport;
  "video-clean": VideoCleanOutcome;
};

export interface WorkerEnvelope {
  id: number;
  req: WorkerRequest;
}

export type WorkerReply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string; name?: string };
