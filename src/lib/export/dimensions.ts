import type { ExportSettings } from "@/types/export";

export const MAX_OUTPUT_EDGE = 16384;

/** Compute output dimensions from export settings. */
export function targetDimensions(width: number, height: number, s: Pick<ExportSettings, "resolution" | "customWidth" | "customHeight" | "keepAspect">) {
  let w = width;
  let h = height;
  if (s.resolution === "75" || s.resolution === "50" || s.resolution === "25") {
    const f = Number(s.resolution) / 100;
    w = width * f;
    h = height * f;
  } else if (s.resolution === "custom") {
    const cw = s.customWidth && s.customWidth > 0 ? s.customWidth : undefined;
    const ch = s.customHeight && s.customHeight > 0 ? s.customHeight : undefined;
    if (s.keepAspect) {
      if (cw && ch) {
        const scale = Math.min(cw / width, ch / height);
        w = width * scale;
        h = height * scale;
      } else if (cw) {
        w = cw;
        h = (height * cw) / width;
      } else if (ch) {
        h = ch;
        w = (width * ch) / height;
      }
    } else {
      w = cw ?? width;
      h = ch ?? height;
    }
  }
  w = Math.max(1, Math.min(MAX_OUTPUT_EDGE, Math.round(w)));
  h = Math.max(1, Math.min(MAX_OUTPUT_EDGE, Math.round(h)));
  return { width: w, height: h };
}
