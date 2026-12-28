/**
 * Export a cleaned image in the requested format and size. When the requested
 * output equals the verified cleaned file, that file is used directly
 * (no generational quality loss).
 */
import type { ExportSettings } from "@/types/export";
import type { CleanedImage, ImageFlags, ImageFormat } from "@/types/image";
import type { CleaningOptions, MetadataReport, VerificationReport } from "@/types/metadata";
import type { EncodeTarget } from "../image/render";
import { prepareSource, run } from "../processing/engine";
import { FORMATS } from "../utils/format-detection";
import { targetDimensions } from "./dimensions";

export interface ExportSource {
  id: string;
  name: string;
  cleaned: CleanedImage;
  flags?: ImageFlags;
  report?: MetadataReport;
}

export interface ImageExport {
  blob: Blob;
  format: ImageFormat;
  width: number;
  height: number;
  notes: string[];
  verification?: VerificationReport;
}

export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportError";
  }
}

function resolveTarget(settings: ExportSettings, cleaned: CleanedImage): ImageFormat {
  if (settings.format === "original" || settings.format === "pdf") return cleaned.format;
  return settings.format;
}

function backgroundFor(settings: ExportSettings, target: ImageFormat): string | null {
  if (target === "jpeg") return settings.background === "custom" ? settings.backgroundColor : "#ffffff";
  if (settings.background === "white") return "#ffffff";
  if (settings.background === "custom") return settings.backgroundColor;
  return null;
}

function resizeSvg(text: string, width: number, height: number, origW: number, origH: number): string {
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (!root.getAttribute("viewBox") && origW && origH) root.setAttribute("viewBox", `0 0 ${origW} ${origH}`);
  root.setAttribute("width", String(width));
  root.setAttribute("height", String(height));
  return new XMLSerializer().serializeToString(doc);
}

export async function exportImage(src: ExportSource, settings: ExportSettings, cleaningOptions: CleaningOptions): Promise<ImageExport> {
  const { cleaned } = src;
  const target = resolveTarget(settings, cleaned);
  const { width, height } = targetDimensions(cleaned.width, cleaned.height, settings);
  const resized = width !== cleaned.width || height !== cleaned.height;
  const background = backgroundFor(settings, target);
  const hasAlpha = src.flags?.hasAlpha !== false;
  const needsFlatten = !!background && target !== "jpeg" && hasAlpha && cleaned.format !== "jpeg";
  const notes: string[] = [];

  // 1) Same format, same size, no background change → the verified cleaned file.
  if (target === cleaned.format && !resized && !needsFlatten) {
    notes.push(
      cleaned.method === "lossless-strip"
        ? "Exported the verified cleaned file as-is (no re-encoding, no quality loss)."
        : "Exported the verified cleaned file as-is.",
    );
    if (settings.format !== "original" && (target === "jpeg" || target === "webp")) {
      notes.push("Quality setting not applied: the image already is in this format, so it was not re-compressed.");
    }
    return { blob: cleaned.blob, format: target, width, height, notes };
  }

  // 2) Formats browsers cannot encode.
  if (target === "gif") {
    throw new ExportError(
      src.flags?.animated
        ? "Animated GIFs can only be exported at their original size in GIF format (browsers cannot encode GIF). Choose PNG or WebP to export the first frame at another size."
        : "Browsers cannot encode GIF images. Export at the original size, or choose PNG/WebP.",
    );
  }
  if (target === "svg") {
    if (needsFlatten) notes.push("Background setting ignored for SVG output (vector file).");
    const text = resizeSvg(await cleaned.blob.text(), width, height, cleaned.width, cleaned.height);
    notes.push(`SVG display size set to ${width}×${height}; vector content unchanged.`);
    return { blob: new Blob([text], { type: "image/svg+xml" }), format: "svg", width, height, notes };
  }
  if (target === "heic") throw new ExportError("Browsers cannot encode HEIC images.");

  // 3) Re-render via canvas.
  const source = await prepareSource(cleaned.blob, cleaned.format);
  const r = await run({
    op: "render",
    format: cleaned.format,
    source,
    opts: { width, height, target: target as EncodeTarget, quality: settings.quality, background },
  });
  if (target !== cleaned.format) notes.push(`Converted from ${FORMATS[cleaned.format].label} to ${FORMATS[target].label}.`);
  if (resized) notes.push(`Resized from ${cleaned.width}×${cleaned.height} to ${width}×${height}.`);
  if (target === "jpeg" || target === "webp" || target === "avif") notes.push(`Encoded at ${Math.round(settings.quality * 100)}% quality.`);
  if (r.flattenedTransparency) {
    notes.push(target === "jpeg" ? "Transparency lost: JPEG does not support transparency, so transparent areas were filled." : "Transparent areas were filled with the chosen background.");
  }
  if (src.flags?.animated) notes.push("Animation lost: only the first frame was exported.");

  // 4) Verify the new file independently.
  let verification: VerificationReport | undefined;
  if (src.report) {
    verification = await run({ op: "verify", file: r.blob, format: target, options: cleaningOptions, original: src.report, reencoded: true });
    notes.push(verification.passed ? "Output verified: none of the removed metadata is present." : "Warning: verification found metadata in the exported file.");
  }
  return { blob: r.blob, format: target, width, height, notes, verification };
}
