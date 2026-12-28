"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Lock, Upload } from "lucide-react";
import { ACCEPT_ATTRIBUTE } from "@/lib/utils/format-detection";
import { LIMITS } from "@/lib/config";
import { formatBytes } from "@/lib/utils/file-size";
import { cn } from "@/lib/utils/cn";

const FORMAT_LIST = "JPEG, PNG, WebP, GIF, BMP, TIFF, AVIF, HEIC, SVG";

export function ImageUploader({ onFiles, compact }: { onFiles: (files: File[]) => void; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  const take = useCallback(
    (list: FileList | File[] | null | undefined) => {
      const files = Array.from(list ?? []).filter((f) => f.size >= 0);
      if (files.length) onFiles(files);
    },
    [onFiles],
  );

  // Paste images from the clipboard (desktop convenience).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) {
        e.preventDefault();
        take(files);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [take]);

  const open = () => input.current?.click();

  return (
    <div
      onDragEnter={(e) => {
        e.preventDefault();
        depth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        depth.current = 0;
        setDragging(false);
        take(e.dataTransfer.files);
      }}
      className={cn(
        "group relative rounded-2xl border-2 border-dashed transition-colors",
        dragging ? "border-accent bg-accent-soft" : "border-border-strong bg-surface hover:border-accent/60",
        compact ? "px-4 py-4" : "px-5 py-12 sm:py-16",
      )}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT_ATTRIBUTE}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        data-testid="file-input"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
      {compact ? (
        <button type="button" onClick={open} className="flex w-full items-center justify-center gap-2 text-[13.5px] font-medium text-muted hover:text-fg">
          <ImagePlus className="h-4 w-4" aria-hidden />
          Drop more images here or <span className="text-accent underline-offset-2 group-hover:underline">browse</span>
        </button>
      ) : (
        <div className="flex flex-col items-center text-center">
          <div className={cn("flex h-14 w-14 items-center justify-center rounded-2xl transition-colors", dragging ? "bg-accent text-accent-fg" : "bg-accent-soft text-accent")}>
            <Upload className="h-6 w-6" aria-hidden />
          </div>
          <p className="mt-4 text-[17px] font-semibold tracking-tight">{dragging ? "Drop to add your images" : "Drag & drop images here"}</p>
          <p className="mt-1 text-[14px] text-muted">or choose them from your device or photo library</p>
          <button
            type="button"
            onClick={open}
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-[14.5px] font-medium text-accent-fg shadow-sm transition-colors hover:bg-accent-hover"
          >
            <ImagePlus className="h-[18px] w-[18px]" aria-hidden />
            Choose images
          </button>
          <p className="mt-5 max-w-md text-[12px] leading-relaxed text-subtle">
            {FORMAT_LIST} · up to {formatBytes(LIMITS.maxFileBytes, 0)} each · multiple files supported
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-muted">
            <Lock className="h-3.5 w-3.5 text-accent" aria-hidden />
            Files are opened locally and never uploaded
          </p>
        </div>
      )}
    </div>
  );
}
