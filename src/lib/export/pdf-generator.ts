/**
 * Local PDF generation with pdf-lib (lazy-loaded). No document metadata
 * (producer, creator, dates) is written.
 */
import type { ExportSettings, PdfSettings } from "@/types/export";
import type { CleanedImage } from "@/types/image";
import { prepareSource, run } from "../processing/engine";
import { targetDimensions } from "./dimensions";

const PT_PER_MM = 72 / 25.4;
const PX_TO_PT = 0.75; // 96 dpi CSS pixels → points

const PAGE_SIZES: Record<Exclude<PdfSettings["pageSize"], "fit">, [number, number]> = {
  a4: [595.28, 841.89],
  a3: [841.89, 1190.55],
  letter: [612, 792],
};

export interface PdfImageInput {
  cleaned: CleanedImage;
  hasAlpha: boolean | "unknown";
  orientation?: number;
}

async function embeddable(input: PdfImageInput, settings: ExportSettings): Promise<{ bytes: Uint8Array; kind: "jpg" | "png"; width: number; height: number }> {
  const { cleaned } = input;
  const dims = targetDimensions(cleaned.width, cleaned.height, settings);
  const resized = dims.width !== cleaned.width || dims.height !== cleaned.height;
  const upright = !input.orientation || input.orientation === 1;
  if (!resized && upright && (cleaned.format === "jpeg" || cleaned.format === "png")) {
    return { bytes: new Uint8Array(await cleaned.blob.arrayBuffer()), kind: cleaned.format === "jpeg" ? "jpg" : "png", ...dims };
  }
  const alpha = input.hasAlpha !== false;
  const target = alpha ? "png" : "jpeg";
  const source = await prepareSource(cleaned.blob, cleaned.format);
  const r = await run({ op: "render", format: cleaned.format, source, opts: { ...dims, target, quality: settings.quality, background: null } });
  return { bytes: new Uint8Array(await r.blob.arrayBuffer()), kind: target === "png" ? "png" : "jpg", ...dims };
}

export async function generatePdf(
  inputs: PdfImageInput[],
  settings: ExportSettings,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const { PDFDocument, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = await import("pdf-lib");
  const doc = await PDFDocument.create({ updateMetadata: false });
  const p = settings.pdf;
  const margin = Math.max(0, p.margin) * PT_PER_MM;

  for (let i = 0; i < inputs.length; i++) {
    const img = await embeddable(inputs[i], settings);
    const embedded = img.kind === "jpg" ? await doc.embedJpg(img.bytes) : await doc.embedPng(img.bytes);
    const naturalW = img.width * PX_TO_PT;
    const naturalH = img.height * PX_TO_PT;

    let pageW: number;
    let pageH: number;
    if (p.pageSize === "fit") {
      pageW = naturalW + margin * 2;
      pageH = naturalH + margin * 2;
    } else {
      [pageW, pageH] = PAGE_SIZES[p.pageSize];
      if (p.orientation === "landscape") [pageW, pageH] = [pageH, pageW];
    }
    const page = doc.addPage([pageW, pageH]);
    const boxW = Math.max(1, pageW - margin * 2);
    const boxH = Math.max(1, pageH - margin * 2);

    let scale: number;
    if (p.pageSize === "fit") scale = 1;
    else if (p.fit === "fill") scale = Math.max(boxW / naturalW, boxH / naturalH);
    else if (p.fit === "original") scale = Math.min(1, boxW / naturalW, boxH / naturalH);
    else scale = Math.min(boxW / naturalW, boxH / naturalH);

    const w = naturalW * scale;
    const h = naturalH * scale;
    const x = margin + (boxW - w) / 2;
    const y = margin + (boxH - h) / 2;
    if (p.fit === "fill" && p.pageSize !== "fit") {
      page.pushOperators(pushGraphicsState(), rectangle(margin, margin, boxW, boxH), clip(), endPath());
      page.drawImage(embedded, { x, y, width: w, height: h });
      page.pushOperators(popGraphicsState());
    } else {
      page.drawImage(embedded, { x, y, width: w, height: h });
    }
    onProgress?.(i + 1, inputs.length);
  }
  const bytes = await doc.save({ useObjectStreams: true });
  return new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
}
