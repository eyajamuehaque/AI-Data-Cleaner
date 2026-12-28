"use client";

import { memo } from "react";
import { AlertCircle, CheckCircle2, Eye, Loader2, MapPin, RotateCcw, ShieldAlert, X } from "lucide-react";
import type { UploadedImage } from "@/types/image";
import { FORMATS } from "@/lib/utils/format-detection";
import { formatBytes, sizeDelta } from "@/lib/utils/file-size";
import { cn } from "@/lib/utils/cn";
import { Badge } from "../ui/Card";

const STAGE_LABEL: Record<UploadedImage["stage"], string> = {
  queued: "Waiting",
  reading: "Reading image",
  scanning: "Scanning metadata",
  scanned: "Metadata scanned",
  cleaning: "Cleaning image",
  verifying: "Verifying output",
  cleaned: "Cleaned",
  failed: "Failed",
};

function StageIndicator({ item }: { item: UploadedImage }) {
  const working = ["queued", "reading", "scanning", "cleaning", "verifying"].includes(item.stage);
  if (working)
    return (
      <span className="flex items-center gap-1.5 text-[12px] text-muted">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden />
        {STAGE_LABEL[item.stage]}…
      </span>
    );
  if (item.stage === "failed")
    return (
      <span className="flex items-center gap-1.5 text-[12px] text-danger">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden />
        Failed
      </span>
    );
  if (item.stage === "cleaned") {
    const ok = item.verification?.passed;
    return (
      <span className={cn("flex items-center gap-1.5 text-[12px] font-medium", ok ? "text-success" : "text-warning")}>
        {ok ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : <ShieldAlert className="h-3.5 w-3.5" aria-hidden />}
        {ok ? "Cleaned & verified" : "Cleaned — check report"}
      </span>
    );
  }
  const n = item.report?.fields.length ?? 0;
  return <span className="text-[12px] text-muted">{n ? `${n} metadata field${n === 1 ? "" : "s"} found` : "No metadata fields found"}</span>;
}

function CardImpl({
  item,
  onInspect,
  onRemove,
  onSelect,
  onRetry,
}: {
  item: UploadedImage;
  onInspect: (id: string) => void;
  onRemove: (id: string) => void;
  onSelect: (id: string, v: boolean) => void;
  onRetry: (id: string) => void;
}) {
  const hasGps = item.report?.blocks.gps.status === "detected";
  const fmt = FORMATS[item.format];
  const inspectable = !!item.report;
  return (
    <li
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-xl border bg-surface shadow-sm transition-shadow hover:shadow-md",
        item.selected ? "border-border" : "border-border opacity-80",
        item.stage === "failed" && "border-danger/40",
      )}
      data-testid="image-card"
      data-stage={item.stage}
    >
      <button
        type="button"
        onClick={() => inspectable && onInspect(item.id)}
        disabled={!inspectable}
        aria-label={`Inspect ${item.name}`}
        className="checker relative block aspect-[4/3] w-full overflow-hidden"
      >
        {item.thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.thumbUrl} alt="" className="h-full w-full object-contain" draggable={false} />
        ) : (
          <span className="flex h-full items-center justify-center text-subtle">
            {item.stage === "failed" ? <AlertCircle className="h-6 w-6 text-danger" /> : <Loader2 className="h-6 w-6 animate-spin" />}
          </span>
        )}
        {inspectable ? (
          <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/25 group-hover:opacity-100">
            <span className="flex items-center gap-1.5 rounded-lg bg-surface/95 px-2.5 py-1.5 text-[12px] font-medium text-fg shadow-sm">
              <Eye className="h-3.5 w-3.5" aria-hidden /> Inspect
            </span>
          </span>
        ) : null}
      </button>

      <label className="absolute left-2 top-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-md bg-surface/90 shadow-sm backdrop-blur" title="Include in batch actions">
        <input type="checkbox" checked={item.selected} onChange={(e) => onSelect(item.id, e.target.checked)} aria-label={`Select ${item.name}`} className="h-4 w-4" />
      </label>
      <button
        type="button"
        onClick={() => onRemove(item.id)}
        aria-label={`Remove ${item.name}`}
        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-md bg-surface/90 text-muted shadow-sm backdrop-blur transition-colors hover:text-danger"
      >
        <X className="h-4 w-4" />
      </button>
      {hasGps ? (
        <span className="pointer-events-none absolute left-11 top-2" title="This image contains GPS location data">
          <Badge tone="danger" className="h-7 px-2 shadow-sm">
            <MapPin className="h-3 w-3" aria-hidden /> GPS
          </Badge>
        </span>
      ) : null}

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <p className="truncate text-[13px] font-medium" title={item.name}>
          {item.name}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted">
          <Badge>{fmt.label}</Badge>
          <span>{formatBytes(item.size)}</span>
          {item.width ? (
            <span>
              · {item.width}×{item.height}
            </span>
          ) : null}
          {item.flags?.animated ? <Badge tone="info">Animated</Badge> : null}
          {item.cleaned ? (
            <span className="text-subtle">
              → {formatBytes(item.cleaned.blob.size)} ({sizeDelta(item.size, item.cleaned.blob.size)})
            </span>
          ) : null}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <StageIndicator item={item} />
          {item.stage === "failed" ? (
            <button type="button" onClick={() => onRetry(item.id)} className="flex items-center gap-1 text-[12px] font-medium text-accent hover:underline">
              <RotateCcw className="h-3 w-3" aria-hidden /> Retry
            </button>
          ) : null}
        </div>
        {item.error ? <p className="text-[12px] leading-snug text-danger">{item.error}</p> : null}
      </div>
    </li>
  );
}

export const UploadedImageCard = memo(CardImpl);
