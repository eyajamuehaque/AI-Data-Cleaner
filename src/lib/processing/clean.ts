/**
 * Clean one image end-to-end: strip (or re-encode when the format requires
 * it) and then verify the output independently.
 */
import type { CleanedImage, ImageFlags, ImageFormat } from "@/types/image";
import type { CleaningOptions, MetadataReport, VerificationReport } from "@/types/metadata";
import { canEncode, type EncodeTarget } from "../image/render";
import { FORMATS } from "../utils/format-detection";
import { prepareSource, run } from "./engine";

export interface CleanInput {
  file: File;
  format: ImageFormat;
  report: MetadataReport;
  flags?: ImageFlags;
  width?: number;
  height?: number;
}

export type CleanStage = "cleaning" | "verifying";

export interface CleanOutput {
  cleaned: Omit<CleanedImage, "url">;
  verification: VerificationReport;
}

async function reencodeTarget(format: ImageFormat, options: CleaningOptions): Promise<EncodeTarget> {
  if (format === "tiff") return "tiff";
  if (format === "bmp") return "bmp";
  if (format === "avif" && (await canEncode("avif"))) return "avif";
  return options.fallbackFormat;
}

export async function cleanImage(input: CleanInput, options: CleaningOptions, onStage: (s: CleanStage) => void): Promise<CleanOutput> {
  const { file, format, report } = input;
  onStage("cleaning");

  if (format === "svg") {
    const { cleanSvgText, verifySvgText } = await import("../metadata/svg-pipeline");
    const text = await file.text();
    const r = cleanSvgText(text, options);
    onStage("verifying");
    const verification = verifySvgText(r.text, options, report);
    const blob = new Blob([r.text], { type: "image/svg+xml" });
    return {
      cleaned: { blob, format: "svg", width: input.width ?? 0, height: input.height ?? 0, method: "lossless-strip", notes: r.notes },
      verification,
    };
  }

  const outcome = await run({ op: "clean", file, format, options });
  let blob: Blob;
  let outFormat: ImageFormat = format;
  let method: CleanedImage["method"] = "lossless-strip";
  const notes = [...outcome.notes];
  let width = input.width ?? 0;
  let height = input.height ?? 0;

  if (outcome.kind === "bytes") {
    blob = new Blob([outcome.bytes.buffer as ArrayBuffer], { type: FORMATS[format].mime });
  } else {
    method = "re-encode";
    const target = await reencodeTarget(format, options);
    notes.push(outcome.reason);
    const source = await prepareSource(file, format);
    const lossy = target === "jpeg" || target === "avif" || target === "webp";
    const r = await run({
      op: "render",
      format,
      source,
      opts: { width: 0, height: 0, target, quality: 0.92, background: target === "jpeg" ? "#ffffff" : null },
    });
    blob = r.blob;
    width = r.width;
    height = r.height;
    outFormat = target as ImageFormat;
    if (outFormat !== format) {
      notes.push(`Converted from ${FORMATS[format].label} to ${FORMATS[outFormat].label}${format === "heic" ? " because browsers cannot write HEIC files" : ""}.`);
    } else notes.push(`Re-encoded as a new ${FORMATS[outFormat].label} file containing no metadata.`);
    if (lossy) notes.push("Lossy re-encode at 92% quality; small visual differences are possible.");
    else notes.push("Lossless re-encode: pixel values are preserved (8 bits per channel).");
    if (r.flattenedTransparency) notes.push("Transparent areas were filled with white because JPEG has no transparency.");
    if (input.flags?.animated) notes.push("Animation could not be preserved: only the first frame was kept.");
    notes.push("Colors were converted to sRGB by the browser; embedded color profiles and HDR information are not retained.");
  }

  onStage("verifying");
  const verification = await run({ op: "verify", file: blob, format: outFormat, options, original: report, reencoded: method === "re-encode" });
  return { cleaned: { blob, format: outFormat, width, height, method, notes }, verification };
}
