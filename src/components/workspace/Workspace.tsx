"use client";

import { useCallback, useState } from "react";
import { Download, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { useImageStore } from "@/hooks/useImageStore";
import { useImageProcessor } from "@/hooks/useImageProcessor";
import { useExport } from "@/hooks/useExport";
import { cn } from "@/lib/utils/cn";
import { Button } from "../ui/Button";
import { Card, CardHeader } from "../ui/Card";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { ImageUploader } from "../uploader/ImageUploader";
import { UploadedImageCard } from "../uploader/UploadedImageCard";
import { UploadProgress } from "../uploader/UploadProgress";
import { CleaningOptions } from "../metadata/CleaningOptions";
import { ExportPanel } from "../export/ExportPanel";
import { InspectDialog } from "./InspectDialog";

const STEPS = ["Upload", "Inspect", "Clean", "Export"];

export function Workspace() {
  const { state, dispatch, removeImage, clearAll } = useImageStore();
  const { addFiles, cleanImages, retry, progress } = useImageProcessor();
  const exporter = useExport();
  const [confirmClear, setConfirmClear] = useState(false);
  const { items, options, exportSettings, inspectId } = state;

  const onInspect = useCallback((id: string) => dispatch({ type: "inspect", id }), [dispatch]);
  const onSelect = useCallback((id: string, selected: boolean) => dispatch({ type: "select", id, selected }), [dispatch]);
  const onRetry = useCallback((id: string) => void retry(id), [retry]);

  const scanned = items.filter((i) => i.stage === "scanned" || i.stage === "cleaned");
  const cleanedCount = items.filter((i) => i.stage === "cleaned").length;
  const busy = !!progress;
  const selected = items.filter((i) => i.selected);
  const allSelected = items.length > 0 && selected.length === items.length;
  const step = !items.length ? 0 : cleanedCount ? 3 : scanned.length ? 2 : 1;
  const cleanTargets = scanned.filter((i) => i.selected);
  const stale = cleanedCount > 0;

  return (
    <section id="clean" aria-labelledby="clean-h" className="mx-auto max-w-6xl scroll-mt-20 px-4 sm:px-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="clean-h" className="text-xl font-semibold tracking-tight sm:text-2xl">
            Clean your images
          </h2>
          <p className="mt-1 text-[14px] text-muted">Everything below runs in this browser tab. Nothing is uploaded.</p>
        </div>
        <ol className="flex items-center gap-1.5 text-[12px]" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-1.5">
              <span
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium",
                  i < step ? "bg-accent-soft text-accent" : i === step ? "bg-fg text-bg" : "bg-surface-2 text-subtle",
                )}
              >
                {i + 1}. {s}
              </span>
              {i < STEPS.length - 1 ? <span className="h-px w-2 bg-border-strong" aria-hidden /> : null}
            </li>
          ))}
        </ol>
      </div>

      {!items.length ? (
        <ImageUploader onFiles={addFiles} />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[13px] text-muted">
                <input type="checkbox" checked={allSelected} onChange={(e) => dispatch({ type: "selectAll", selected: e.target.checked })} className="h-4 w-4" />
                {items.length} image{items.length === 1 ? "" : "s"} · {selected.length} selected
              </label>
              <Button variant="ghost" size="sm" onClick={() => setConfirmClear(true)} disabled={busy} data-testid="clear-all">
                <Trash2 className="h-3.5 w-3.5" aria-hidden /> Clear all
              </Button>
            </div>
            {progress ? <UploadProgress {...progress} /> : null}
            <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 xl:grid-cols-3">
              {items.map((item) => (
                <UploadedImageCard key={item.id} item={item} onInspect={onInspect} onRemove={removeImage} onSelect={onSelect} onRetry={onRetry} />
              ))}
            </ul>
            <ImageUploader onFiles={addFiles} compact />
          </div>

          <aside className="space-y-4 lg:sticky lg:top-20">
            <Card>
              <CardHeader icon={<Sparkles className="h-4 w-4" />} title="Cleaning options" description="Choose what to remove. You can re-clean any time." />
              <div className="p-5">
                <CleaningOptions options={options} onChange={(o) => dispatch({ type: "options", options: o })} disabled={busy} />
                <Button
                  size="lg"
                  className="mt-5 w-full"
                  onClick={() => cleanImages(cleanTargets.map((i) => i.id))}
                  disabled={!cleanTargets.length || busy}
                  loading={busy && progress?.label.startsWith("Cleaning")}
                  data-testid="clean-button"
                >
                  <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
                  {stale ? "Clean again" : "Clean"} {cleanTargets.length} image{cleanTargets.length === 1 ? "" : "s"}
                </Button>
                {stale ? <p className="mt-2 text-center text-[11.5px] text-subtle">Changed the options? Clean again to apply them.</p> : null}
              </div>
            </Card>
            <Card>
              <CardHeader icon={<Download className="h-4 w-4" />} title="Export" description="Download in the original format or convert." />
              <div className="p-5">
                <ExportPanel
                  items={items}
                  settings={exportSettings}
                  onSettings={(s) => dispatch({ type: "export", settings: s })}
                  runExport={exporter.runExport}
                  progress={exporter.progress}
                  files={exporter.files}
                  clearFiles={exporter.clearFiles}
                />
              </div>
            </Card>
          </aside>
        </div>
      )}

      <InspectDialog
        items={items}
        id={inspectId}
        onNavigate={onInspect}
        onClose={() => dispatch({ type: "inspect", id: null })}
        onClean={(id) => cleanImages([id])}
      />
      <ConfirmDialog
        open={confirmClear}
        title="Clear all images?"
        confirmLabel="Clear all"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          setConfirmClear(false);
          exporter.clearFiles();
          clearAll();
        }}
      >
        This removes all {items.length} image{items.length === 1 ? "" : "s"} and their cleaned versions from this tab and frees the memory they use. Files
        you already downloaded are not affected.
      </ConfirmDialog>
    </section>
  );
}
