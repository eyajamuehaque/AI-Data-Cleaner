import { cn } from "@/lib/utils/cn";

/**
 * Determinate progress when `value` is known (0–100), otherwise an
 * indeterminate activity bar. We never invent percentages.
 */
export function Progress({ value, label, className }: { value?: number; label?: string; className?: string }) {
  const determinate = typeof value === "number" && Number.isFinite(value);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={determinate ? 0 : undefined}
      aria-valuemax={determinate ? 100 : undefined}
      aria-valuenow={determinate ? Math.round(value) : undefined}
      className={cn("relative h-1.5 w-full overflow-hidden rounded-full bg-surface-3", className)}
    >
      {determinate ? (
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      ) : (
        <div className="animate-indeterminate absolute inset-y-0 w-2/5 rounded-full bg-accent/70" />
      )}
    </div>
  );
}
