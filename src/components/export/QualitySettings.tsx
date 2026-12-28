"use client";

import { Link2, Link2Off } from "lucide-react";
import type { BackgroundMode, ExportSettings, ResolutionPreset } from "@/types/export";
import { cn } from "@/lib/utils/cn";
import { Segmented } from "../ui/Switch";

const QUALITY_PRESETS = [1, 0.95, 0.9, 0.85, 0.8, 0.7];

export function QualitySettings({
  settings,
  onChange,
  showQuality,
  allowTransparent,
  aspect,
}: {
  settings: ExportSettings;
  onChange: (patch: Partial<ExportSettings>) => void;
  showQuality: boolean;
  allowTransparent: boolean;
  /** width / height of the reference image for linked custom sizes. */
  aspect: number | null;
}) {
  const setWidth = (w: number | undefined) => {
    if (settings.keepAspect && aspect && w) onChange({ customWidth: w, customHeight: Math.max(1, Math.round(w / aspect)) });
    else onChange({ customWidth: w });
  };
  const setHeight = (h: number | undefined) => {
    if (settings.keepAspect && aspect && h) onChange({ customHeight: h, customWidth: Math.max(1, Math.round(h * aspect)) });
    else onChange({ customHeight: h });
  };
  const num = (v: string) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 16384) : undefined;
  };

  return (
    <div className="space-y-4">
      {showQuality ? (
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="quality" className="text-[12.5px] font-medium">
              Quality
            </label>
            <span className="text-[12.5px] tabular-nums text-muted">{Math.round(settings.quality * 100)}%</span>
          </div>
          <input
            id="quality"
            type="range"
            min={0.1}
            max={1}
            step={0.01}
            value={settings.quality}
            onChange={(e) => onChange({ quality: Number(e.target.value) })}
            className="mt-1.5 w-full"
          />
          <div className="mt-1.5 flex flex-wrap gap-1">
            {QUALITY_PRESETS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onChange({ quality: q })}
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[11.5px] tabular-nums",
                  Math.abs(settings.quality - q) < 0.005 ? "border-accent bg-accent-soft text-accent" : "border-border text-muted hover:text-fg",
                )}
              >
                {Math.round(q * 100)}%
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <p className="mb-1.5 text-[12.5px] font-medium">Resolution</p>
        <Segmented<ResolutionPreset>
          ariaLabel="Resolution"
          value={settings.resolution}
          onChange={(resolution) => onChange({ resolution })}
          options={[
            { value: "original", label: "Original" },
            { value: "75", label: "75%" },
            { value: "50", label: "50%" },
            { value: "25", label: "25%" },
            { value: "custom", label: "Custom" },
          ]}
        />
        {settings.resolution === "custom" ? (
          <div className="mt-2 flex items-end gap-2">
            <label className="min-w-0 flex-1 text-[11.5px] text-muted">
              Width (px)
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={16384}
                value={settings.customWidth ?? ""}
                onChange={(e) => setWidth(num(e.target.value))}
                className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-[13px] text-fg"
              />
            </label>
            <button
              type="button"
              aria-pressed={settings.keepAspect}
              aria-label={settings.keepAspect ? "Aspect ratio locked" : "Aspect ratio unlocked"}
              title="Maintain aspect ratio"
              onClick={() => onChange({ keepAspect: !settings.keepAspect })}
              className={cn("mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border", settings.keepAspect ? "border-accent bg-accent-soft text-accent" : "border-border text-muted")}
            >
              {settings.keepAspect ? <Link2 className="h-4 w-4" /> : <Link2Off className="h-4 w-4" />}
            </button>
            <label className="min-w-0 flex-1 text-[11.5px] text-muted">
              Height (px)
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={16384}
                value={settings.customHeight ?? ""}
                onChange={(e) => setHeight(num(e.target.value))}
                className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-[13px] text-fg"
              />
            </label>
          </div>
        ) : null}
        {settings.resolution === "custom" && settings.keepAspect ? (
          <p className="mt-1.5 text-[11.5px] text-subtle">With several images, each keeps its own aspect ratio and fits within this box.</p>
        ) : null}
      </div>

      <div>
        <p className="mb-1.5 text-[12.5px] font-medium">Background</p>
        <div className="flex items-center gap-2">
          <Segmented<BackgroundMode>
            className="flex-1"
            ariaLabel="Background"
            value={!allowTransparent && settings.background === "transparent" ? "white" : settings.background}
            onChange={(background) => onChange({ background })}
            options={[
              { value: "transparent", label: "Transparent", disabled: !allowTransparent, title: allowTransparent ? undefined : "This format has no transparency" },
              { value: "white", label: "White" },
              { value: "custom", label: "Color" },
            ]}
          />
          {settings.background === "custom" ? (
            <input
              type="color"
              aria-label="Background color"
              value={settings.backgroundColor}
              onChange={(e) => onChange({ backgroundColor: e.target.value })}
              className="h-9 w-10 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-1"
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
