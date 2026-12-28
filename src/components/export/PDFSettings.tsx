"use client";

import type { PdfFit, PdfOrientation, PdfPageSize, PdfSettings as Settings } from "@/types/export";
import { Segmented, Switch } from "../ui/Switch";

export function PDFSettings({ value, onChange, count }: { value: Settings; onChange: (p: Settings) => void; count: number }) {
  const set = (patch: Partial<Settings>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      <p className="text-[12px] font-semibold uppercase tracking-wider text-subtle">PDF settings</p>
      <div>
        <p className="mb-1.5 text-[12.5px] font-medium">Page size</p>
        <Segmented<PdfPageSize>
          ariaLabel="Page size"
          value={value.pageSize}
          onChange={(pageSize) => set({ pageSize })}
          options={[
            { value: "a4", label: "A4" },
            { value: "a3", label: "A3" },
            { value: "letter", label: "Letter" },
            { value: "fit", label: "Fit image" },
          ]}
        />
      </div>
      {value.pageSize !== "fit" ? (
        <>
          <div>
            <p className="mb-1.5 text-[12.5px] font-medium">Orientation</p>
            <Segmented<PdfOrientation>
              ariaLabel="Page orientation"
              value={value.orientation}
              onChange={(orientation) => set({ orientation })}
              options={[
                { value: "portrait", label: "Portrait" },
                { value: "landscape", label: "Landscape" },
              ]}
            />
          </div>
          <div>
            <p className="mb-1.5 text-[12.5px] font-medium">Image placement</p>
            <Segmented<PdfFit>
              ariaLabel="Image placement"
              value={value.fit}
              onChange={(fit) => set({ fit })}
              options={[
                { value: "fit", label: "Fit page" },
                { value: "fill", label: "Fill page" },
                { value: "original", label: "Original size" },
              ]}
            />
          </div>
        </>
      ) : null}
      <label className="block text-[12.5px] font-medium">
        <span className="flex justify-between">
          Margin <span className="tabular-nums text-muted">{value.margin} mm</span>
        </span>
        <input type="range" min={0} max={40} step={1} value={value.margin} onChange={(e) => set({ margin: Number(e.target.value) })} className="mt-1 w-full" />
      </label>
      {count > 1 ? (
        <Switch id="pdf-combine" label="Combine into one PDF" description={value.combine ? `${count} pages in a single file` : `${count} separate PDF files`} checked={value.combine} onChange={(combine) => set({ combine })} />
      ) : null}
    </div>
  );
}
