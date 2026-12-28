"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, ShieldCheck } from "lucide-react";
import type { UploadedImage } from "@/types/image";
import { EXTENSIONS, outputName } from "@/lib/export/filenames";
import { downloadBlob } from "@/lib/export/download-manager";
import { FORMATS } from "@/lib/utils/format-detection";
import { formatBytes } from "@/lib/utils/file-size";
import { cn } from "@/lib/utils/cn";
import { Dialog } from "../ui/Dialog";
import { Button } from "../ui/Button";
import { MetadataReport } from "../metadata/MetadataReport";
import { VerificationReport } from "../metadata/VerificationReport";
import { ImagePreview } from "../preview/ImagePreview";

type Tab = "metadata" | "preview" | "verification";

export function InspectDialog({
  items,
  id,
  onNavigate,
  onClose,
  onClean,
}: {
  items: UploadedImage[];
  id: string | null;
  onNavigate: (id: string) => void;
  onClose: () => void;
  onClean: (id: string) => void;
}) {
  const list = items.filter((i) => i.report);
  const index = list.findIndex((i) => i.id === id);
  const item = index >= 0 ? list[index] : null;
  const [tab, setTab] = useState<Tab>("metadata");
  const [lastId, setLastId] = useState(id);
  if (id !== lastId) {
    setLastId(id);
    const next = list.find((i) => i.id === id);
    if (tab === "verification" && !next?.verification) setTab("metadata");
  }

  const prev = index > 0 ? list[index - 1] : null;
  const next = index >= 0 && index < list.length - 1 ? list[index + 1] : null;

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      if (e.key === "ArrowLeft" && prev) onNavigate(prev.id);
      if (e.key === "ArrowRight" && next) onNavigate(next.id);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [item, prev, next, onNavigate]);

  if (!item || !item.report) return null;

  const tabs: { value: Tab; label: string; disabled?: boolean }[] = [
    { value: "metadata", label: "Metadata" },
    { value: "preview", label: "Preview" },
    { value: "verification", label: "Verification", disabled: !item.verification },
  ];

  return (
    <Dialog
      open
      onClose={onClose}
      size="xl"
      title={item.name}
      description={`${FORMATS[item.format].label} · ${formatBytes(item.size)}${item.width ? ` · ${item.width}×${item.height}` : ""}${list.length > 1 ? ` · ${index + 1} of ${list.length}` : ""}`}
      headerExtra={
        list.length > 1 ? (
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Previous image" disabled={!prev} onClick={() => prev && onNavigate(prev.id)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-30">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" aria-label="Next image" disabled={!next} onClick={() => next && onNavigate(next.id)} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-30">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        ) : null
      }
      footer={
        <>
          {item.cleaned ? (
            <Button
              variant="primary"
              onClick={() => downloadBlob(item.cleaned!.blob, outputName(item.name, EXTENSIONS[item.cleaned!.format], "", 0, 1))}
            >
              <Download className="h-4 w-4" aria-hidden /> Download cleaned {FORMATS[item.cleaned.format].label}
            </Button>
          ) : item.stage === "scanned" ? (
            <Button onClick={() => onClean(item.id)}>
              <ShieldCheck className="h-4 w-4" aria-hidden /> Clean this image
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="sticky top-0 z-10 border-b border-border bg-surface/95 px-4 pt-2 backdrop-blur sm:px-5">
        <div role="tablist" aria-label="Image details" className="flex gap-4">
          {tabs.map((t) => (
            <button
              key={t.value}
              role="tab"
              type="button"
              aria-selected={tab === t.value}
              disabled={t.disabled}
              onClick={() => setTab(t.value)}
              className={cn(
                "-mb-px border-b-2 px-0.5 pb-2.5 pt-1 text-[13.5px] font-medium transition-colors disabled:opacity-40",
                tab === t.value ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg",
              )}
            >
              {t.label}
              {t.value === "verification" && item.verification ? (
                <span className={cn("ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle", item.verification.passed ? "bg-success" : "bg-danger")} />
              ) : null}
            </button>
          ))}
        </div>
      </div>
      <div className="px-4 py-5 sm:px-5">
        {tab === "metadata" ? <MetadataReport report={item.report} /> : null}
        {tab === "preview" ? <ImagePreview item={item} /> : null}
        {tab === "verification" && item.verification ? <VerificationReport report={item.verification} cleaned={item.cleaned} /> : null}
      </div>
    </Dialog>
  );
}
