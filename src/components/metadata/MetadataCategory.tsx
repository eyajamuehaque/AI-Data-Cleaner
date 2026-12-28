"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { FieldCategory, MetadataField } from "@/types/metadata";
import { cn } from "@/lib/utils/cn";
import { Badge } from "../ui/Card";
import { CATEGORY_META } from "./labels";

export function MetadataCategory({ category, fields, defaultOpen }: { category: FieldCategory; fields: MetadataField[]; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const meta = CATEGORY_META[category];
  const Icon = meta.icon;
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 bg-surface px-3.5 py-3 text-left transition-colors hover:bg-surface-2"
      >
        <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", meta.sensitive ? "bg-warning-soft text-warning" : "bg-surface-2 text-muted")}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium">{meta.label}</span>
          <span className="block truncate text-[12px] text-muted">{meta.description}</span>
        </span>
        <Badge tone={meta.sensitive ? "warning" : "neutral"}>{fields.length}</Badge>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-subtle transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open ? (
        <dl className="divide-y divide-border border-t border-border bg-surface">
          {fields.map((f, i) => (
            <div key={`${f.key}-${i}`} className="grid grid-cols-1 gap-0.5 px-3.5 py-2.5 sm:grid-cols-[minmax(140px,38%)_1fr] sm:gap-3">
              <dt className="flex items-center gap-1.5 text-[12.5px] text-muted">
                <span className="truncate">{f.label}</span>
                <span className="shrink-0 rounded bg-surface-2 px-1 py-px font-mono text-[10px] text-subtle">{f.source}</span>
              </dt>
              <dd className="break-words font-mono text-[12.5px] text-fg [overflow-wrap:anywhere]">{f.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
