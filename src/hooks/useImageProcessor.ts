"use client";

import { useCallback, useRef, useState } from "react";
import type { UploadedImage } from "@/types/image";
import { LIMITS, processingConcurrency } from "@/lib/config";
import { pixelLimitError, validateFile } from "@/lib/image/image-validator";
import { prepareSource, run } from "@/lib/processing/engine";
import { cleanImage } from "@/lib/processing/clean";
import { newId, runPool } from "@/lib/utils/memory-cleanup";
import { useToast } from "@/components/ui/Toast";
import { useImageStore } from "./useImageStore";

export interface BatchProgress {
  label: string;
  done: number;
  total: number;
}

function friendly(e: unknown, fallback: string): string {
  if (e instanceof RangeError) return "Insufficient device memory to process this image.";
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

export function useImageProcessor() {
  const { getState, dispatch } = useImageStore();
  const { toast } = useToast();
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const busy = useRef(false);

  const update = useCallback((id: string, patch: Partial<UploadedImage>) => dispatch({ type: "update", id, patch }), [dispatch]);
  const exists = useCallback((id: string) => getState().items.some((i) => i.id === id), [getState]);

  /** Read, decode (for thumbnail + validation) and scan one image. */
  const ingest = useCallback(
    async (item: UploadedImage) => {
      const { id, file } = item;
      try {
        update(id, { stage: "reading" });
        const v = await validateFile(file);
        if (!v.ok) throw new Error(v.error);
        update(id, { format: v.format });

        update(id, { stage: "scanning" });
        let scan;
        if (v.format === "svg") {
          const { scanSvgText } = await import("@/lib/metadata/svg-pipeline");
          scan = scanSvgText(await file.text());
        } else {
          scan = await run({ op: "scan", file, format: v.format });
        }
        if (!exists(id)) return;
        const tooBig = pixelLimitError(scan.width, scan.height);
        if (tooBig) throw new Error(tooBig);

        // Decode for thumbnail: this also proves the image is decodable.
        const needsDisplay = v.format === "heic" || v.format === "tiff";
        const source = await prepareSource(file, v.format);
        const probe = await run({ op: "probe", source, format: v.format, thumbEdge: LIMITS.thumbnailEdge, displayEdge: needsDisplay ? 2560 : undefined });
        if (!exists(id)) return;
        const report = { ...scan.report, warnings: [...v.warnings, ...scan.report.warnings] };
        update(id, {
          stage: "scanned",
          report,
          flags: scan.flags,
          width: probe.width,
          height: probe.height,
          thumbUrl: URL.createObjectURL(probe.thumb),
          displayUrl: probe.display ? URL.createObjectURL(probe.display) : URL.createObjectURL(file),
        });
      } catch (e) {
        if (exists(id)) update(id, { stage: "failed", error: friendly(e, "Unable to read this image.") });
      }
    },
    [exists, update],
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      const room = LIMITS.maxFiles - getState().items.length;
      if (room <= 0) {
        toast({ tone: "warning", title: "Image limit reached", description: `You can work with up to ${LIMITS.maxFiles} images at once.` });
        return;
      }
      const accepted = files.slice(0, room);
      if (accepted.length < files.length) {
        toast({ tone: "warning", title: `${files.length - accepted.length} file(s) skipped`, description: `Up to ${LIMITS.maxFiles} images per session.` });
      }
      const items: UploadedImage[] = accepted.map((file) => ({
        id: newId(),
        file,
        name: file.name || "image",
        size: file.size,
        format: "jpeg",
        stage: "queued",
        selected: true,
      }));
      dispatch({ type: "add", items });
      let done = 0;
      setProgress({ label: "Reading and scanning", done, total: items.length });
      await runPool(items, processingConcurrency(), async (item) => {
        await ingest(item);
        setProgress({ label: "Reading and scanning", done: ++done, total: items.length });
      });
      setProgress(null);
      const results = getState().items.filter((i) => items.some((n) => n.id === i.id));
      const failed = results.filter((i) => i.stage === "failed");
      const withMeta = results.filter((i) => i.report && i.report.fields.length > 0).length;
      if (failed.length) {
        toast({
          tone: "error",
          title: failed.length === results.length ? "Could not open the file(s)" : `${failed.length} file(s) could not be opened`,
          description: failed[0].error,
        });
      }
      if (results.length - failed.length > 0) {
        toast({
          tone: "info",
          title: `Scanned ${results.length - failed.length} image(s)`,
          description: withMeta ? `Metadata found in ${withMeta} image(s). Review it, then clean.` : "No readable metadata fields were found.",
        });
      }
    },
    [dispatch, getState, ingest, toast],
  );

  /** Clean the given images (default: all scanned/cleaned, non-failed). */
  const cleanImages = useCallback(
    async (ids?: string[]) => {
      if (busy.current) return;
      const { items, options } = getState();
      const targets = items.filter((i) => (ids ? ids.includes(i.id) : true) && i.report && (i.stage === "scanned" || i.stage === "cleaned"));
      if (!targets.length) return;
      busy.current = true;
      let done = 0;
      setProgress({ label: "Cleaning and verifying", done, total: targets.length });
      await runPool(targets, processingConcurrency(), async (item) => {
        const old = item.cleaned;
        try {
          const out = await cleanImage(
            { file: item.file, format: item.format, report: item.report!, flags: item.flags, width: item.width, height: item.height },
            options,
            (s) => update(item.id, { stage: s, error: undefined }),
          );
          if (!exists(item.id)) return;
          // Browsers other than Safari can't display TIFF: render a preview from the cleaned file itself.
          let previewUrl: string | undefined;
          if (out.cleaned.format === "tiff") {
            const probe = await run({ op: "probe", source: out.cleaned.blob, format: "tiff", thumbEdge: 64, displayEdge: 2560 });
            if (probe.display) previewUrl = URL.createObjectURL(probe.display);
          }
          if (old?.url) URL.revokeObjectURL(old.url);
          if (old?.previewUrl) URL.revokeObjectURL(old.previewUrl);
          update(item.id, {
            stage: "cleaned",
            cleaned: { ...out.cleaned, url: URL.createObjectURL(out.cleaned.blob), previewUrl },
            verification: out.verification,
          });
        } catch (e) {
          if (exists(item.id)) update(item.id, { stage: "failed", error: friendly(e, "Processing failed.") });
        } finally {
          setProgress({ label: "Cleaning and verifying", done: ++done, total: targets.length });
        }
      });
      busy.current = false;
      setProgress(null);
      const after = getState().items.filter((i) => targets.some((t) => t.id === i.id));
      const ok = after.filter((i) => i.stage === "cleaned");
      const failed = after.filter((i) => i.stage === "failed");
      const unverified = ok.filter((i) => i.verification && !i.verification.passed);
      if (ok.length) {
        toast({
          tone: unverified.length ? "warning" : "success",
          title: `Cleaned ${ok.length} image(s)`,
          description: unverified.length
            ? `${unverified.length} image(s) still contain metadata you chose to remove — see the verification report.`
            : "Verification passed: none of the removed metadata remains.",
        });
      }
      if (failed.length) toast({ tone: "error", title: `${failed.length} image(s) failed`, description: failed[0].error });
    },
    [exists, getState, toast, update],
  );

  /** Re-run ingest for a failed image (e.g. after freeing memory). */
  const retry = useCallback(
    async (id: string) => {
      const item = getState().items.find((i) => i.id === id);
      if (!item) return;
      update(id, { stage: "queued", error: undefined });
      await ingest(item);
    },
    [getState, ingest, update],
  );

  return { addFiles, cleanImages, retry, progress };
}
