"use client";

import type { ExportFormat } from "@/types/export";
import { cn } from "@/lib/utils/cn";

export interface FormatOption {
  value: ExportFormat;
  label: string;
  hint: string;
  available: boolean;
  reason?: string;
}

export function FormatSelector({ value, onChange, options }: { value: ExportFormat; onChange: (f: ExportFormat) => void; options: FormatOption[] }) {
  return (
    <div role="radiogroup" aria-label="Output format" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={!o.available}
          title={o.available ? o.hint : o.reason}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-lg border px-2 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40",
            value === o.value ? "border-accent bg-accent-soft" : "border-border bg-surface hover:bg-surface-2",
          )}
        >
          <span className={cn("block text-[13px] font-semibold", value === o.value ? "text-accent" : "text-fg")}>{o.label}</span>
          <span className="block truncate text-[11px] text-muted">{o.available ? o.hint : "Unavailable"}</span>
        </button>
      ))}
    </div>
  );
}
