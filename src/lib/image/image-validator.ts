import type { ImageFormat } from "@/types/image";
import { LIMITS } from "../config";
import { formatBytes } from "../utils/file-size";
import { detectFormat, formatFromExtension, FORMATS } from "../utils/format-detection";

export type ValidationResult = { ok: true; format: ImageFormat; warnings: string[] } | { ok: false; error: string };

/** Validate by real file signature, size and (cheaply) structure. */
export async function validateFile(file: File): Promise<ValidationResult> {
  if (file.size === 0) return { ok: false, error: "The file is empty." };
  if (file.size > LIMITS.maxFileBytes) {
    return { ok: false, error: `File too large (${formatBytes(file.size)}). The limit is ${formatBytes(LIMITS.maxFileBytes, 0)} per image.` };
  }
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  } catch {
    return { ok: false, error: "The file could not be read. It may have been moved or the browser denied access." };
  }
  const format = detectFormat(head);
  const byName = formatFromExtension(file.name);
  if (!format) {
    if (byName || file.type.startsWith("image/")) {
      return { ok: false, error: "Unsupported or unrecognised image format. The file content does not match any supported image type." };
    }
    return { ok: false, error: "Unsupported file: this is not a supported image." };
  }
  const warnings: string[] = [];
  if (byName && byName !== format) {
    warnings.push(`The file extension suggests ${FORMATS[byName].label}, but the content is ${FORMATS[format].label}. It is treated as ${FORMATS[format].label}.`);
  }
  return { ok: true, format, warnings };
}

export function pixelLimitError(width?: number, height?: number): string | null {
  if (!width || !height) return null;
  const mp = (width * height) / 1e6;
  if (width * height > LIMITS.maxPixels) {
    return `Image too large to process safely (${mp.toFixed(0)} megapixels; limit ${(LIMITS.maxPixels / 1e6).toFixed(0)} MP).`;
  }
  return null;
}
