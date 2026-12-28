import { Progress } from "../ui/Progress";

/** Batch progress: real counts of completed images, never a simulated percentage. */
export function UploadProgress({ label, done, total }: { label: string; done: number; total: number }) {
  const pct = total ? (done / total) * 100 : undefined;
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-3" aria-live="polite">
      <div className="mb-2 flex items-center justify-between text-[13px]">
        <span className="font-medium">{label}…</span>
        <span className="tabular-nums text-muted">
          {done} / {total}
        </span>
      </div>
      <Progress value={done === 0 ? undefined : pct} label={label} />
    </div>
  );
}
