import type { UploadedImage } from "@/types/image";
import { FORMATS } from "@/lib/utils/format-detection";
import { formatBytes, sizeDelta } from "@/lib/utils/file-size";
import { BeforeAfterSlider } from "./BeforeAfterSlider";

function Stat({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
      <p className="text-[11px] font-medium uppercase tracking-wider text-subtle">{label}</p>
      <p className="mt-1 text-[13px]">
        <span className="text-muted">{before}</span>
        <span className="mx-1.5 text-subtle">→</span>
        <span className="font-medium">{after}</span>
      </p>
    </div>
  );
}

export function ImagePreview({ item }: { item: UploadedImage }) {
  const { cleaned } = item;
  if (!item.displayUrl) return null;
  if (!cleaned) {
    return (
      <div className="space-y-3">
        <div className="checker flex h-[46dvh] min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.displayUrl} alt={item.name} className="max-h-full max-w-full object-contain" />
        </div>
        <p className="text-[13px] text-muted">Clean this image to see a before/after comparison.</p>
      </div>
    );
  }
  const afterUrl = cleaned.previewUrl ?? cleaned.url;
  return (
    <div className="space-y-4">
      <BeforeAfterSlider before={item.displayUrl} after={afterUrl} alt={item.name} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Stat label="Format" before={FORMATS[item.format].label} after={FORMATS[cleaned.format].label} />
        <Stat label="Dimensions" before={`${item.width ?? "?"}×${item.height ?? "?"}`} after={`${cleaned.width}×${cleaned.height}`} />
        <Stat label="File size" before={formatBytes(item.size)} after={`${formatBytes(cleaned.blob.size)} (${sizeDelta(item.size, cleaned.blob.size)})`} />
      </div>
      <p className="text-[12px] text-subtle">
        {cleaned.method === "lossless-strip"
          ? "Lossless: only metadata was removed. The compressed image data is byte-for-byte identical to the original."
          : "Re-encoded: the image was decoded and written as a new file. See the verification tab for details."}
        {cleaned.previewUrl ? " The cleaned preview is rendered from the cleaned file because this browser can’t display its format directly." : ""}
      </p>
    </div>
  );
}
