"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileArchive, Share2, X } from "lucide-react";
import type { ExportedFile } from "@/hooks/useExport";
import { canShareFiles, downloadBlob, isIOS, shareBlob } from "@/lib/export/download-manager";
import { formatBytes } from "@/lib/utils/file-size";
import { Notice } from "../ui/Card";

/** Manual download / share list — always available, so blocked auto-downloads never strand the user. */
export function DownloadActions({ files, onClear }: { files: ExportedFile[]; onClear: () => void }) {
  const [shareable, setShareable] = useState(false);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      setShareable(canShareFiles());
      setIos(isIOS());
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const total = useMemo(() => files.reduce((n, f) => n + f.blob.size, 0), [files]);
  if (!files.length) return null;

  return (
    <div className="space-y-2.5 rounded-xl border border-border bg-surface-2/60 p-3" data-testid="downloads">
      <div className="flex items-center justify-between">
        <p className="text-[12.5px] font-semibold">
          Ready to save · {files.length} file{files.length > 1 ? "s" : ""} · {formatBytes(total)}
        </p>
        <button type="button" onClick={onClear} aria-label="Clear download list" className="rounded-md p-1 text-subtle hover:text-fg">
          <X className="h-4 w-4" />
        </button>
      </div>
      {ios ? (
        <Notice tone="neutral" className="py-2 text-[12px]">
          On iPhone and iPad, use <strong>Share</strong> and choose “Save Image” to add photos to your library, or <strong>Download</strong> to save to Files.
        </Notice>
      ) : null}
      <ul className="max-h-64 space-y-1.5 overflow-y-auto">
        {files.map((f) => (
          <li key={f.key} className="flex items-center gap-2 rounded-lg bg-surface px-2.5 py-2">
            {f.filename.endsWith(".zip") ? <FileArchive className="h-4 w-4 shrink-0 text-accent" aria-hidden /> : null}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium" title={f.filename}>
                {f.filename}
              </p>
              <p className="truncate text-[11px] text-muted" title={f.notes.join(" ")}>
                {formatBytes(f.blob.size)}
                {f.notes[0] ? ` · ${f.notes[0]}` : ""}
              </p>
            </div>
            {shareable && !f.filename.endsWith(".zip") ? (
              <button
                type="button"
                onClick={() => shareBlob(f.blob, f.filename)}
                className="flex h-8 items-center gap-1 rounded-lg px-2 text-[12px] font-medium text-muted hover:bg-surface-2 hover:text-fg"
                aria-label={`Share ${f.filename}`}
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden /> Share
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => downloadBlob(f.blob, f.filename)}
              className="flex h-8 items-center gap-1 rounded-lg bg-surface-2 px-2 text-[12px] font-medium text-fg hover:bg-surface-3"
              aria-label={`Download ${f.filename}`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden /> Download
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
