import type { VerificationReport } from "@/types/metadata";
import { formatBytes } from "../utils/file-size";

export interface ReportEntry {
  originalName: string;
  outputName: string;
  originalFormat: string;
  outputFormat: string;
  originalSize: number;
  outputSize: number;
  originalDims?: string;
  outputDims?: string;
  method: string;
  notes: string[];
  verification?: VerificationReport;
  error?: string;
}

const STATUS_LABEL: Record<string, string> = {
  removed: "Removed",
  preserved: "Preserved",
  remaining: "STILL PRESENT",
  "not-present": "Not present",
  "not-inspected": "Not inspected",
};

/** Plain-text processing report included in ZIP exports. */
export function buildTextReport(entries: ReportEntry[]): string {
  const lines: string[] = [
    "AI Data Cleaner processing report",
    "===========================",
    "",
    "All processing happened locally in your browser. No image was uploaded.",
    "Metadata removal does not remove invisible watermarks and does not change",
    "how pixel-based AI-detection tools classify an image.",
    "",
  ];
  entries.forEach((e, i) => {
    lines.push(`${String(i + 1).padStart(3, "0")}. ${e.originalName}`);
    if (e.error) {
      lines.push(`     FAILED: ${e.error}`, "");
      return;
    }
    lines.push(`     Output:      ${e.outputName}`);
    lines.push(`     Format:      ${e.originalFormat} → ${e.outputFormat}`);
    lines.push(`     Size:        ${formatBytes(e.originalSize)} → ${formatBytes(e.outputSize)}`);
    if (e.originalDims || e.outputDims) lines.push(`     Dimensions:  ${e.originalDims ?? "?"} → ${e.outputDims ?? "?"}`);
    lines.push(`     Method:      ${e.method}`);
    if (e.verification) {
      lines.push(`     Verification: ${e.verification.passed ? "PASSED" : "FAILED"}`);
      for (const item of e.verification.items) {
        lines.push(`       - ${item.label}: ${STATUS_LABEL[item.status] ?? item.status}${item.detail ? ` (${item.detail})` : ""}`);
      }
    }
    for (const n of e.notes) lines.push(`     * ${n}`);
    lines.push("");
  });
  return lines.join("\r\n");
}
