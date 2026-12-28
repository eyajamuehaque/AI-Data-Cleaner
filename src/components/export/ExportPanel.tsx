"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Download, FileArchive, FileText, Info } from "lucide-react";
import type { ExportFormat, ExportSettings } from "@/types/export";
import type { UploadedImage } from "@/types/image";
import type { Delivery, ExportedFile, ExportProgress } from "@/hooks/useExport";
import { canEncode } from "@/lib/image/render";
import { targetDimensions } from "@/lib/export/dimensions";
import { Button } from "../ui/Button";
import { Notice } from "../ui/Card";
import { Progress } from "../ui/Progress";
import { Segmented } from "../ui/Switch";
import { FormatSelector, type FormatOption } from "./FormatSelector";
import { QualitySettings } from "./QualitySettings";
import { PDFSettings } from "./PDFSettings";
import { DownloadActions } from "./DownloadActions";

type Scope = "all" | "selected";

export function ExportPanel({
  items,
  settings,
  onSettings,
  runExport,
  progress,
  files,
  clearFiles,
}: {
  items: UploadedImage[];
  settings: ExportSettings;
  onSettings: (s: ExportSettings) => void;
  runExport: (items: UploadedImage[], override?: Partial<ExportSettings>, delivery?: Delivery) => Promise<void>;
  progress: ExportProgress | null;
  files: ExportedFile[];
  clearFiles: () => void;
}) {
  const [scope, setScope] = useState<Scope>("all");
  const [support, setSupport] = useState<{ webp: boolean; avif: boolean }>({ webp: true, avif: false });

  useEffect(() => {
    let alive = true;
    Promise.all([canEncode("webp"), canEncode("avif")]).then(([webp, avif]) => alive && setSupport({ webp, avif }));
    // Warm the export libraries so ZIP/PDF also work offline later (cached by the service worker).
    const idle = (cb: () => void) => ("requestIdleCallback" in window ? window.requestIdleCallback(cb) : setTimeout(cb, 1500));
    idle(() => {
      import("jszip").catch(() => undefined);
      import("pdf-lib").catch(() => undefined);
    });
    return () => {
      alive = false;
    };
  }, []);

  const cleaned = items.filter((i) => i.stage === "cleaned" && i.cleaned);
  const selectedCleaned = cleaned.filter((i) => i.selected);
  const targets = scope === "selected" ? selectedCleaned : cleaned;
  const set = (patch: Partial<ExportSettings>) => onSettings({ ...settings, ...patch });

  const formatOptions: FormatOption[] = [
    { value: "original", label: "Original", hint: "Keep format", available: true },
    { value: "png", label: "PNG", hint: "Lossless", available: true },
    { value: "jpeg", label: "JPEG", hint: "Small, no alpha", available: true },
    { value: "webp", label: "WebP", hint: "Small + alpha", available: support.webp, reason: "This browser cannot encode WebP (common on Safari)." },
    { value: "avif", label: "AVIF", hint: "Smallest", available: support.avif, reason: "This browser cannot encode AVIF." },
    { value: "tiff", label: "TIFF", hint: "Uncompressed", available: true },
    { value: "bmp", label: "BMP", hint: "Uncompressed", available: true },
    { value: "pdf", label: "PDF", hint: "Document", available: true },
  ];

  // If the chosen format became unavailable (e.g. Safari + WebP), fall back to Original.
  const current = formatOptions.find((o) => o.value === settings.format);
  const effectiveFormat: ExportFormat = current?.available ? settings.format : "original";

  const analysis = useMemo(() => {
    const warnings: string[] = [];
    const infos: string[] = [];
    const resizing = settings.resolution !== "original";
    for (const i of targets) {
      const src = i.cleaned!.format;
      const target = effectiveFormat === "original" || effectiveFormat === "pdf" ? src : effectiveFormat;
      if (target === "jpeg" && src !== "jpeg" && i.flags?.hasAlpha !== false) {
        warnings.push("Transparency will be lost: JPEG has no transparency, so transparent areas are filled with the background color.");
      }
      if (i.flags?.animated && (target !== src || resizing || effectiveFormat === "pdf")) {
        warnings.push("Animated images: only the first frame can be exported in this configuration. Use Original format at original size to keep animation.");
      }
      if (src === "gif" && effectiveFormat === "original" && resizing) {
        warnings.push("GIF images can’t be resized in GIF format (browsers can’t encode GIF). Those images will fail — choose PNG or WebP instead.");
      }
    }
    if (effectiveFormat === "original") {
      infos.push(
        resizing
          ? "Images are re-encoded in their own format at the new size."
          : "The verified cleaned files are exported as they are — no re-encoding, no quality loss.",
      );
    } else if (effectiveFormat !== "pdf") {
      infos.push("Converted images are re-encoded by your browser; color profiles become sRGB. Each output is verified again.");
    }
    return { warnings: Array.from(new Set(warnings)), infos };
  }, [targets, effectiveFormat, settings.resolution]);

  const ref = targets[0]?.cleaned;
  const aspect = ref && ref.height ? ref.width / ref.height : null;
  const outDims = ref ? targetDimensions(ref.width, ref.height, settings) : null;
  const showQuality =
    effectiveFormat === "jpeg" ||
    effectiveFormat === "webp" ||
    effectiveFormat === "avif" ||
    effectiveFormat === "pdf" ||
    (effectiveFormat === "original" && settings.resolution !== "original" && targets.some((t) => ["jpeg", "webp", "avif"].includes(t.cleaned!.format)));
  const allowTransparent = effectiveFormat !== "jpeg";
  const busy = !!progress;
  const disabled = !targets.length || busy;

  if (!cleaned.length) {
    return <p className="text-[13px] text-muted">Clean your images to unlock export. You’ll be able to keep the original format or convert to PNG, JPEG, WebP, TIFF, BMP or PDF.</p>;
  }

  return (
    <div className="space-y-4">
      {selectedCleaned.length !== cleaned.length ? (
        <Segmented<Scope>
          ariaLabel="Images to export"
          value={scope}
          onChange={setScope}
          options={[
            { value: "all", label: `All cleaned (${cleaned.length})` },
            { value: "selected", label: `Selected (${selectedCleaned.length})`, disabled: !selectedCleaned.length },
          ]}
        />
      ) : null}

      <div>
        <p className="mb-1.5 text-[12.5px] font-medium">Output format</p>
        <FormatSelector value={effectiveFormat} onChange={(format) => set({ format })} options={formatOptions} />
      </div>

      {effectiveFormat === "pdf" ? <PDFSettings value={settings.pdf} onChange={(pdf) => set({ pdf })} count={targets.length} /> : null}

      <QualitySettings settings={settings} onChange={set} showQuality={showQuality} allowTransparent={allowTransparent && effectiveFormat !== "pdf"} aspect={aspect} />

      <label className="block text-[12.5px] font-medium">
        File name
        <input
          type="text"
          value={settings.baseName}
          maxLength={80}
          onChange={(e) => set({ baseName: e.target.value })}
          placeholder={targets.length > 1 ? "name → name-001, name-002…" : "original-name-cleaned"}
          className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-[13px] font-normal text-fg placeholder:text-subtle"
        />
      </label>

      {analysis.warnings.map((w) => (
        <Notice key={w} tone="warning" icon={<AlertTriangle className="h-4 w-4" />}>
          {w}
        </Notice>
      ))}
      {analysis.infos.map((w) => (
        <Notice key={w} tone="neutral" icon={<Info className="h-4 w-4" />}>
          {w}
          {outDims && settings.resolution !== "original" && targets.length === 1 ? ` Output: ${outDims.width}×${outDims.height}px.` : ""}
        </Notice>
      ))}

      {progress ? (
        <div className="space-y-1.5" aria-live="polite">
          <div className="flex justify-between text-[12.5px]">
            <span>{progress.label}…</span>
            <span className="tabular-nums text-muted">{progress.total === 100 ? `${progress.done}%` : `${progress.done} / ${progress.total}`}</span>
          </div>
          <Progress value={progress.done ? (progress.done / progress.total) * 100 : undefined} label={progress.label} />
        </div>
      ) : null}

      <div className="space-y-2">
        <Button size="lg" className="w-full" onClick={() => runExport(targets, { format: effectiveFormat }, "auto")} disabled={disabled} loading={busy} data-testid="export-button">
          <Download className="h-[18px] w-[18px]" aria-hidden />
          {targets.length > 1 ? `Export ${targets.length} images` : "Download Image"}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" onClick={() => runExport(targets, { format: "png" }, "auto")} disabled={disabled}>
            Download as PNG
          </Button>
          <Button variant="outline" size="sm" onClick={() => runExport(targets, { format: "jpeg" }, "auto")} disabled={disabled}>
            Download as JPG
          </Button>
          <Button variant="outline" size="sm" onClick={() => runExport(targets, { format: "webp" }, "auto")} disabled={disabled || !support.webp} title={support.webp ? undefined : "WebP encoding is not supported in this browser"}>
            Download as WebP
          </Button>
          <Button variant="outline" size="sm" onClick={() => runExport(targets, { format: "pdf" }, "auto")} disabled={disabled}>
            <FileText className="h-3.5 w-3.5" aria-hidden /> Download as PDF
          </Button>
        </div>
        <Button variant="secondary" className="w-full" onClick={() => runExport(targets, { format: effectiveFormat }, "zip")} disabled={disabled} data-testid="zip-button">
          <FileArchive className="h-4 w-4" aria-hidden />
          Download All as ZIP
        </Button>
      </div>

      <DownloadActions files={files} onClear={clearFiles} />
    </div>
  );
}
