/** SVG variant of the pipeline (needs DOMParser → main thread only). */
import type { CleaningOptions, MetadataReport, VerificationReport } from "@/types/metadata";
import { scanSvg, stripSvg } from "./containers/svg";
import { summariseBlocks } from "./metadata-reader";
import { compareReports } from "./metadata-verifier";
import type { ScanResult } from "./pipeline";

export function svgReport(text: string): { report: MetadataReport; width?: number; height?: number; embeddedRasters: number } {
  const scan = scanSvg(text);
  const blocks = summariseBlocks(scan, null, scan.fields, 0);
  return {
    report: {
      format: "svg",
      blocks,
      fields: scan.fields,
      elements: scan.elements.map((e) => ({ id: e.id, label: e.label, bytes: e.end - e.start, kind: e.kind })),
      aiDeclarations: scan.warnings.filter((w) => w.includes("AI tool")),
      warnings: scan.warnings.filter((w) => !w.includes("AI tool")),
    },
    width: scan.width,
    height: scan.height,
    embeddedRasters: scan.embeddedRasters,
  };
}

export function scanSvgText(text: string): ScanResult {
  const r = svgReport(text);
  return { report: r.report, flags: { animated: false, hasAlpha: true }, width: r.width, height: r.height };
}

export function cleanSvgText(text: string, options: CleaningOptions): { text: string; notes: string[] } {
  const out = stripSvg(text, { xmp: options.removeXmp, comment: options.removeComments, other: options.removeOther });
  const notes = ["SVG cleaned as text: vector content is unchanged."];
  if (options.removeXmp) notes.push("Removed <metadata> blocks.");
  if (options.removeComments) notes.push("Removed XML comments.");
  if (options.removeOther) notes.push("Removed editor-specific elements and attributes (Inkscape, Illustrator, Sketch, …).");
  return { text: out, notes };
}

export function verifySvgText(text: string, options: CleaningOptions, original: MetadataReport): VerificationReport {
  const output = svgReport(text).report;
  return compareReports(original, output, options, false, null);
}
