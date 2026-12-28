/**
 * Metadata pipeline entry points. Pure functions over bytes, safe to run in a
 * Web Worker (SVG excluded — see svg-pipeline.ts) or on the main thread.
 */
import type { ImageFormat, ImageFlags } from "@/types/image";
import type { CleaningOptions, MetadataReport, VerificationReport } from "@/types/metadata";
import { cleanBytes, type CleanOutcome } from "./metadata-cleaner";
import { buildReport, scanContainer } from "./metadata-reader";
import { compareReports, exifrCheck, type IndependentCheck } from "./metadata-verifier";

export interface ScanResult {
  report: MetadataReport;
  flags: ImageFlags;
  width?: number;
  height?: number;
}

export async function scanBytes(bytes: Uint8Array, format: ImageFormat): Promise<ScanResult> {
  const scan = scanContainer(bytes, format);
  const { report } = await buildReport(scan, bytes);
  return {
    report,
    flags: { animated: scan.animated, hasAlpha: scan.hasAlpha, frameCount: scan.frameCount },
    width: scan.width,
    height: scan.height,
  };
}

export async function cleanImageBytes(bytes: Uint8Array, format: ImageFormat, options: CleaningOptions): Promise<CleanOutcome> {
  const scan = scanContainer(bytes, format);
  const { tiff } = await buildReport(scan, bytes);
  return cleanBytes(bytes, scan, tiff, options);
}

export async function reportFor(bytes: Uint8Array, format: ImageFormat): Promise<MetadataReport> {
  const scan = scanContainer(bytes, format);
  return (await buildReport(scan, bytes)).report;
}

export async function verifyBytes(
  bytes: Uint8Array,
  format: ImageFormat,
  options: CleaningOptions,
  original: MetadataReport,
  reencoded: boolean,
  independent: IndependentCheck = exifrCheck,
): Promise<VerificationReport> {
  const output = await reportFor(bytes, format);
  let second = null;
  try {
    second = await independent(bytes, format);
  } catch {
    second = null;
  }
  return compareReports(original, output, options, reencoded, second);
}
