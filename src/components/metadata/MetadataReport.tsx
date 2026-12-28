"use client";

import { useState } from "react";
import { AlertTriangle, Bot, ChevronDown, Layers } from "lucide-react";
import type { MetadataReport as Report } from "@/types/metadata";
import { formatBytes } from "@/lib/utils/file-size";
import { cn } from "@/lib/utils/cn";
import { Notice } from "../ui/Card";
import { BLOCK_LABELS, BLOCK_ORDER, BlockStatusBadge, CATEGORY_ORDER } from "./labels";
import { MetadataCategory } from "./MetadataCategory";

export function MetadataReport({ report }: { report: Report }) {
  const [showStructure, setShowStructure] = useState(false);
  const groups = CATEGORY_ORDER.map((c) => ({ category: c, fields: report.fields.filter((f) => f.category === c) })).filter((g) => g.fields.length);
  const metadataBytes = report.elements.filter((e) => e.kind !== "image" && e.kind !== "structure").reduce((n, e) => n + e.bytes, 0);

  return (
    <div className="space-y-5">
      <section aria-labelledby="analysis-h">
        <h3 id="analysis-h" className="mb-2.5 text-[13px] font-semibold uppercase tracking-wider text-subtle">
          Metadata Analysis
        </h3>
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2">
          {BLOCK_ORDER.map((k) => {
            const b = report.blocks[k];
            return (
              <div key={k} className="flex items-center justify-between gap-3 bg-surface px-3.5 py-2.5" title={b.note}>
                <span className="text-[13px] text-fg">{BLOCK_LABELS[k]}</span>
                <span className="flex items-center gap-2">
                  {b.status === "detected" && b.bytes ? <span className="hidden text-[11px] text-subtle sm:inline">{formatBytes(b.bytes)}</span> : null}
                  <BlockStatusBadge status={b.status} kind={k} />
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[12px] text-subtle">
          “Not found” means the file was fully inspected and the block is absent. “Not supported” means this format cannot carry it.
          {metadataBytes ? ` Metadata occupies about ${formatBytes(metadataBytes)} of this file.` : ""}
        </p>
      </section>

      {report.aiDeclarations.length ? (
        <Notice tone="info" icon={<Bot className="h-4 w-4" />} title="Explicit AI-generation statements found in metadata">
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {report.aiDeclarations.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="mt-1.5">
            These are statements stored in metadata, not a judgement about the pixels. Removing them does not remove invisible watermarks and does not change how
            pixel-based AI detectors classify an image.
          </p>
        </Notice>
      ) : null}

      {report.warnings.length ? (
        <Notice tone="warning" icon={<AlertTriangle className="h-4 w-4" />} title="Notes about this file">
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {report.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <section aria-labelledby="fields-h">
        <h3 id="fields-h" className="mb-2.5 text-[13px] font-semibold uppercase tracking-wider text-subtle">
          Detected values {report.fields.length ? `(${report.fields.length})` : ""}
        </h3>
        {groups.length ? (
          <div className="space-y-2">
            {groups.map((g, i) => (
              <MetadataCategory key={g.category} category={g.category} fields={g.fields} defaultOpen={i === 0} />
            ))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted">No readable metadata values were found in this file.</p>
        )}
      </section>

      {report.elements.length ? (
        <section>
          <button type="button" onClick={() => setShowStructure((s) => !s)} aria-expanded={showStructure} className="flex items-center gap-2 text-[13px] font-medium text-muted hover:text-fg">
            <Layers className="h-4 w-4" aria-hidden />
            File structure ({report.elements.length} parts)
            <ChevronDown className={cn("h-4 w-4 transition-transform", showStructure && "rotate-180")} aria-hidden />
          </button>
          {showStructure ? (
            <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border font-mono text-[12px]">
              {report.elements.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 bg-surface px-3 py-1.5">
                  <span className={cn("truncate", e.kind === "image" || e.kind === "structure" ? "text-muted" : "text-warning")}>{e.label}</span>
                  <span className="shrink-0 text-subtle">{e.bytes ? formatBytes(e.bytes) : ""}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
