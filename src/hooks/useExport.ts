"use client";

import { useCallback, useRef, useState } from "react";
import type { ExportSettings } from "@/types/export";
import type { UploadedImage } from "@/types/image";
import { exportImage } from "@/lib/export/export-image";
import { EXTENSIONS, outputName, sanitizeName, uniqueNames } from "@/lib/export/filenames";
import { generatePdf } from "@/lib/export/pdf-generator";
import { buildTextReport, type ReportEntry } from "@/lib/export/report";
import { createZip } from "@/lib/export/zip-generator";
import { downloadBlob } from "@/lib/export/download-manager";
import { FORMATS, stripExtension } from "@/lib/utils/format-detection";
import { useToast } from "@/components/ui/Toast";
import { useImageStore } from "./useImageStore";

export interface ExportedFile {
  key: string;
  filename: string;
  blob: Blob;
  notes: string[];
}

export type Delivery = "auto" | "zip" | "files";

export interface ExportProgress {
  label: string;
  done: number;
  total: number;
}

export function useExport() {
  const { getState } = useImageStore();
  const { toast } = useToast();
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [files, setFiles] = useState<ExportedFile[]>([]);
  const busy = useRef(false);

  const runExport = useCallback(
    async (items: UploadedImage[], override: Partial<ExportSettings> = {}, delivery: Delivery = "auto") => {
      if (busy.current) return;
      const { exportSettings, options } = getState();
      const settings: ExportSettings = { ...exportSettings, ...override, pdf: { ...exportSettings.pdf, ...(override.pdf ?? {}) } };
      const ready = items.filter((i) => i.stage === "cleaned" && i.cleaned);
      if (!ready.length) {
        toast({ tone: "warning", title: "Nothing to export", description: "Clean your images first." });
        return;
      }
      busy.current = true;
      const out: ExportedFile[] = [];
      const report: ReportEntry[] = [];
      const failures: string[] = [];
      try {
        if (settings.format === "pdf") {
          const groups = settings.pdf.combine ? [ready] : ready.map((i) => [i]);
          let done = 0;
          setProgress({ label: "Generating PDF", done, total: ready.length });
          const names = uniqueNames(
            groups.map((g, gi) =>
              settings.pdf.combine
                ? `${settings.baseName.trim() ? sanitizeName(settings.baseName) : ready.length > 1 ? "AI-Data-Cleaner-Images" : `${sanitizeName(stripExtension(g[0].name))}-cleaned`}.pdf`
                : outputName(g[0].name, "pdf", settings.baseName, gi, groups.length),
            ),
          );
          for (let gi = 0; gi < groups.length; gi++) {
            try {
              const blob = await generatePdf(
                groups[gi].map((i) => ({ cleaned: i.cleaned!, hasAlpha: i.flags?.hasAlpha ?? "unknown", orientation: i.report?.orientation })),
                settings,
                () => setProgress({ label: "Generating PDF", done: ++done, total: ready.length }),
              );
              out.push({ key: `pdf-${gi}`, filename: names[gi], blob, notes: [`${groups[gi].length} page(s). No document metadata (author, producer, dates) written.`] });
            } catch (e) {
              failures.push(e instanceof Error ? e.message : "PDF generation failed.");
            }
          }
          for (const i of ready) {
            report.push({
              originalName: i.name,
              outputName: names[settings.pdf.combine ? 0 : ready.indexOf(i)] ?? "",
              originalFormat: FORMATS[i.format].label,
              outputFormat: "PDF",
              originalSize: i.size,
              outputSize: out[settings.pdf.combine ? 0 : ready.indexOf(i)]?.blob.size ?? 0,
              method: "Embedded into PDF",
              notes: [],
              verification: i.verification,
            });
          }
        } else {
          setProgress({ label: "Preparing downloads", done: 0, total: ready.length });
          const results: ({ ok: true; item: UploadedImage; res: Awaited<ReturnType<typeof exportImage>> } | { ok: false; item: UploadedImage; error: string })[] = [];
          let done = 0;
          for (const item of ready) {
            try {
              const res = await exportImage({ id: item.id, name: item.name, cleaned: item.cleaned!, flags: item.flags, report: item.report }, settings, options);
              results.push({ ok: true, item, res });
            } catch (e) {
              results.push({ ok: false, item, error: e instanceof Error ? e.message : "Export failed." });
            }
            setProgress({ label: "Preparing downloads", done: ++done, total: ready.length });
          }
          const okResults = results.filter((r) => r.ok);
          const names = uniqueNames(okResults.map((r, idx) => outputName(r.item.name, EXTENSIONS[r.res.format], settings.baseName, idx, okResults.length)));
          okResults.forEach((r, idx) => out.push({ key: r.item.id, filename: names[idx], blob: r.res.blob, notes: r.res.notes }));
          for (const r of results) {
            if (!r.ok) {
              failures.push(`${r.item.name}: ${r.error}`);
              report.push({ originalName: r.item.name, outputName: "", originalFormat: FORMATS[r.item.format].label, outputFormat: "", originalSize: r.item.size, outputSize: 0, method: "", notes: [], error: r.error });
              continue;
            }
            const idx = okResults.indexOf(r);
            report.push({
              originalName: r.item.name,
              outputName: names[idx],
              originalFormat: FORMATS[r.item.format].label,
              outputFormat: FORMATS[r.res.format].label,
              originalSize: r.item.size,
              outputSize: r.res.blob.size,
              originalDims: r.item.width ? `${r.item.width}×${r.item.height}` : undefined,
              outputDims: `${r.res.width}×${r.res.height}`,
              method: r.item.cleaned!.method === "lossless-strip" ? "Lossless metadata removal" : "Re-encoded",
              notes: [...r.item.cleaned!.notes, ...r.res.notes],
              verification: r.res.verification ?? r.item.verification,
            });
          }
        }

        if (!out.length) {
          toast({ tone: "error", title: "Export failed", description: failures[0] });
          return;
        }

        const zipIt = delivery === "zip" || (delivery === "auto" && out.length > 1);
        if (zipIt) {
          setProgress({ label: "Creating ZIP", done: 0, total: 100 });
          const zip = await createZip(
            [...out.map((f) => ({ name: f.filename, data: f.blob })), { name: "processing-report.txt", data: buildTextReport(report) }],
            (p) => setProgress({ label: "Creating ZIP", done: Math.round(p), total: 100 }),
          );
          const zipFile = { key: "zip", filename: "AI-Data-Cleaner-Export.zip", blob: zip, notes: [`${out.length} file(s) and processing-report.txt`] };
          setFiles([zipFile, ...out]);
          downloadBlob(zip, zipFile.filename);
        } else {
          setFiles(out);
          if (delivery === "auto") downloadBlob(out[0].blob, out[0].filename);
        }
        toast({
          tone: failures.length ? "warning" : "success",
          title: delivery === "files" ? "Download ready" : "Export complete",
          description: failures.length ? `${failures.length} item(s) failed: ${failures[0]}` : `${out.length} file(s) prepared locally.`,
        });
      } catch (e) {
        toast({ tone: "error", title: "Export failed", description: e instanceof Error ? e.message : undefined });
      } finally {
        busy.current = false;
        setProgress(null);
      }
    },
    [getState, toast],
  );

  const clearFiles = useCallback(() => setFiles([]), []);

  return { runExport, progress, files, clearFiles };
}
