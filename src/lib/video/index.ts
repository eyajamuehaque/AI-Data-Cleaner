import type { VideoCleanOutcome, VideoOptions, VideoReport } from "@/types/video";
import { u32be } from "../utils/bytes";
import { VIDEO_FORMATS } from "./formats";
import { isMp4, analyzeMp4 } from "./mp4";
import { applyPatches, type Analysis } from "./shared";
import { analyzeWebm } from "./webm";

/** The format is decided by the file's content, never by its extension. */
async function analyze(file: Blob, options: VideoOptions): Promise<Analysis> {
  if (!file.size) throw new Error("This file is empty.");
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (head.length >= 12 && u32be(head, 0) === 0x1a45dfa3) return analyzeWebm(file, options);
  if (head.length >= 12 && isMp4(head)) return analyzeMp4(file, options);
  throw new Error(`Not a supported video. Supported formats: ${VIDEO_FORMATS}.`);
}

export async function scanVideo(file: Blob, options: VideoOptions): Promise<VideoReport> {
  return (await analyze(file, options)).report;
}

export async function cleanVideo(file: Blob, options: VideoOptions): Promise<VideoCleanOutcome> {
  const before = await analyze(file, options);
  const blob = applyPatches(file, before);
  // Verify by parsing the result again from scratch.
  const after = (await analyze(blob, options)).report;
  const intact = after.durationSec === before.report.durationSec && after.width === before.report.width && after.height === before.report.height;
  return { blob, after, passed: intact && !after.fields.some((f) => f.action === "remove") };
}
