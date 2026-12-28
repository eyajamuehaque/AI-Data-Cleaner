"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Info, Loader2, Share2, Sparkles, X, XCircle } from "lucide-react";
import type { VideoCleanOutcome, VideoField, VideoReport } from "@/types/video";
import { canShareFiles, downloadBlob, isIOS, shareBlob } from "@/lib/export/download-manager";
import { sanitizeName } from "@/lib/export/filenames";
import { extensionOf, stripExtension } from "@/lib/utils/format-detection";
import { formatBytes } from "@/lib/utils/file-size";
import { CATEGORY_META, CATEGORY_ORDER } from "../metadata/labels";
import { Button } from "../ui/Button";
import { Badge, Card, Notice } from "../ui/Card";

export interface VideoItem {
  id: string;
  file: File;
  stage: "waiting" | "scanning" | "scanned" | "cleaning" | "cleaned" | "failed";
  report?: VideoReport;
  outcome?: VideoCleanOutcome;
  error?: string;
}

const KNOWN_EXTENSIONS = new Set(["mp4", "m4v", "mov", "qt", "3gp", "3g2", "webm", "mkv"]);

export function cleanedName(item: VideoItem): string {
  const ext = extensionOf(item.file.name);
  return `${sanitizeName(stripExtension(item.file.name))}-cleaned.${KNOWN_EXTENSIONS.has(ext) ? ext : (item.report?.extension ?? "mp4")}`;
}

function formatDuration(sec: number): string {
  const s = Math.round(sec);
  const mm = String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, "0");
  return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
}

/** Plays a local file. The object URL lives only as long as the player is on screen. */
function Player({ blob, name }: { blob: Blob; name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState<Blob | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const url = URL.createObjectURL(blob);
    el.src = url;
    return () => {
      el.removeAttribute("src");
      el.load();
      URL.revokeObjectURL(url);
    };
  }, [blob]);
  return (
    <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
      <video ref={ref} controls playsInline preload="metadata" aria-label={`Preview of ${name}`} className="h-full w-full" onError={() => setFailed(blob)} />
      {failed === blob ? (
        <p className="absolute inset-0 flex items-center justify-center bg-surface-2 p-4 text-center text-[12.5px] text-muted">
          Your browser can’t preview this video format. Cleaning still works.
        </p>
      ) : null}
    </div>
  );
}

function FieldTable({ fields }: { fields: VideoField[] }) {
  return (
    <div className="max-h-80 space-y-4 overflow-y-auto pr-1">
      {CATEGORY_ORDER.map((c) => {
        const rows = fields.filter((f) => f.category === c);
        if (!rows.length) return null;
        const { icon: Icon, label } = CATEGORY_META[c];
        return (
          <section key={c}>
            <h4 className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <Icon className={c === "location" ? "h-3.5 w-3.5 text-danger" : "h-3.5 w-3.5 text-accent"} aria-hidden />
              {label}
            </h4>
            <dl className="mt-1.5 divide-y divide-border text-[12.5px]">
              {rows.map((f) => (
                <div key={`${f.label}:${f.value}:${f.action}`} className="flex gap-3 py-1.5">
                  <dt className="w-2/5 shrink-0 break-words text-muted">{f.label}</dt>
                  <dd className="min-w-0 flex-1 break-words">{f.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        );
      })}
    </div>
  );
}

export function VideoCard({ item, busy, onRemove }: { item: VideoItem; busy: boolean; onRemove: (id: string) => void }) {
  const { file, stage, report, outcome, error } = item;
  const found = report?.fields.filter((f) => f.action === "remove") ?? [];
  const kept = (outcome?.after ?? report)?.fields.filter((f) => f.action === "keep") ?? [];
  const working = stage === "waiting" || stage === "scanning" || stage === "cleaning";
  const name = cleanedName(item);
  const details = [
    report?.formatLabel,
    formatBytes(file.size),
    report?.width && report.height ? `${report.width} × ${report.height}` : null,
    report?.durationSec ? formatDuration(report.durationSec) : null,
  ].filter(Boolean);

  return (
    <Card className="p-4 sm:p-5" data-testid="video-card" data-stage={stage}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-semibold" title={file.name}>
            {file.name}
          </h3>
          <p className="mt-0.5 text-[12.5px] text-muted">{details.join(" · ")}</p>
        </div>
        {stage === "cleaned" ? (
          outcome?.passed ? <Badge tone="success">Cleaned &amp; verified</Badge> : <Badge tone="danger">Check failed</Badge>
        ) : stage === "scanned" ? (
          <Badge tone={found.length ? "warning" : "neutral"}>{found.length ? `${found.length} found` : "Nothing found"}</Badge>
        ) : stage === "failed" ? (
          <Badge tone="danger">Failed</Badge>
        ) : null}
        <button
          type="button"
          onClick={() => onRemove(item.id)}
          disabled={busy}
          aria-label={`Remove ${file.name} from the list`}
          className="rounded-md p-1 text-subtle hover:bg-surface-2 hover:text-fg disabled:opacity-40"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {working ? (
        <p className="mt-4 flex items-center gap-2 text-[13px] text-muted" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          {stage === "cleaning" ? "Removing and verifying…" : stage === "scanning" ? "Reading metadata…" : "Waiting…"}
        </p>
      ) : null}
      {stage === "failed" ? (
        <Notice tone="danger" icon={<XCircle className="h-4 w-4" />} className="mt-4">
          {error}
        </Notice>
      ) : null}

      {report ? (
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <Player blob={outcome?.blob ?? file} name={file.name} />
          <div className="min-w-0 space-y-3">
            {outcome ? (
              <Notice tone={outcome.passed ? "success" : "danger"} icon={outcome.passed ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}>
                {outcome.passed
                  ? `${found.length} metadata ${found.length === 1 ? "entry" : "entries"} removed. Picture and sound were not changed.`
                  : "Some metadata is still in the cleaned file, so it can’t be downloaded."}
              </Notice>
            ) : null}
            {report.aiDeclarations.map((a) => (
              <Notice key={a} tone="info" icon={<Sparkles className="h-4 w-4" />}>
                {a}
              </Notice>
            ))}
            {(outcome?.after ?? report).warnings.map((w) => (
              <Notice key={w} tone="warning" icon={<AlertTriangle className="h-4 w-4" />}>
                {w}
              </Notice>
            ))}
            {found.length ? (
              <details open={!outcome}>
                <summary className="cursor-pointer text-[13px] font-medium">{outcome ? "What was removed" : "What will be removed"}</summary>
                <div className="mt-3">
                  <FieldTable fields={found} />
                </div>
              </details>
            ) : (
              <Notice tone="neutral" icon={<Info className="h-4 w-4" />}>
                No removable metadata was found in this video.
              </Notice>
            )}
            {kept.length ? <p className="text-[12.5px] text-muted">Kept: {[...new Set(kept.map((f) => f.label))].join(", ")}</p> : null}
            {outcome?.passed ? (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => downloadBlob(outcome.blob, name)} data-testid="video-download">
                  <Download className="h-4 w-4" aria-hidden /> Download
                </Button>
                {isIOS() && canShareFiles(outcome.blob, name) ? (
                  <Button variant="outline" onClick={() => void shareBlob(outcome.blob, name)}>
                    <Share2 className="h-4 w-4" aria-hidden /> Share / Save
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
