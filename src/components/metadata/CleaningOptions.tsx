"use client";

import { AlertTriangle, Check } from "lucide-react";
import type { CleaningOptions as Options } from "@/types/metadata";
import { STANDARD_OPTIONS } from "@/lib/metadata/metadata-cleaner";
import { Notice } from "../ui/Card";
import { Segmented, Switch } from "../ui/Switch";

const STANDARD_LIST = [
  "EXIF data (camera, dates, software, serial numbers)",
  "GPS location",
  "XMP and IPTC metadata",
  "Comments and PNG text chunks (incl. AI-generation parameters)",
  "C2PA Content Credentials manifests",
  "Embedded thumbnails, maker notes and vendor data",
];

export function CleaningOptions({ options, onChange, disabled }: { options: Options; onChange: (o: Options) => void; disabled?: boolean }) {
  const set = (patch: Partial<Options>) => onChange({ ...options, ...patch });
  const advanced = options.mode === "advanced";

  return (
    <div className="space-y-4">
      <Segmented
        ariaLabel="Cleaning mode"
        value={options.mode}
        onChange={(mode) => onChange(mode === "standard" ? { ...STANDARD_OPTIONS, fallbackFormat: options.fallbackFormat } : { ...options, mode })}
        options={[
          { value: "standard", label: "Standard Clean" },
          { value: "advanced", label: "Advanced Clean" },
        ]}
      />

      {!advanced ? (
        <div>
          <p className="text-[13px] text-muted">Removes all supported metadata while keeping the image visually identical:</p>
          <ul className="mt-2 space-y-1.5">
            {STANDARD_LIST.map((s) => (
              <li key={s} className="flex items-start gap-2 text-[13px]">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                {s}
              </li>
            ))}
          </ul>
          <p className="mt-2.5 text-[12px] leading-relaxed text-subtle">
            Kept: the color profile (so colors don’t shift) and, if needed, a single EXIF Orientation tag so photos stay upright.
          </p>
        </div>
      ) : (
        <fieldset disabled={disabled} className="space-y-3">
          <div>
            <legend className="text-[12px] font-semibold uppercase tracking-wider text-subtle">EXIF categories</legend>
            <div className="mt-1 divide-y divide-border">
              <Switch id="o-gps" label="Remove GPS location" checked={options.removeGps} onChange={(v) => set({ removeGps: v })} />
              <Switch id="o-cam" label="Remove camera information" description="Make, model, serial numbers, lens, exposure, maker notes" checked={options.removeCamera} onChange={(v) => set({ removeCamera: v })} />
              <Switch id="o-sw" label="Remove software information" checked={options.removeSoftware} onChange={(v) => set({ removeSoftware: v })} />
              <Switch id="o-dt" label="Remove date and time" checked={options.removeDateTime} onChange={(v) => set({ removeDateTime: v })} />
              <Switch id="o-cr" label="Remove creator information" description="Artist, copyright, descriptions, comments in EXIF" checked={options.removeCreator} onChange={(v) => set({ removeCreator: v })} />
              <Switch id="o-oth" label="Remove remaining EXIF tags" description="Resolution, color space, version tags… (Orientation is always kept)" checked={options.removeOtherExif} onChange={(v) => set({ removeOtherExif: v })} />
            </div>
          </div>
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wider text-subtle">Metadata blocks</p>
            <div className="mt-1 divide-y divide-border">
              <Switch id="o-xmp" label="Remove XMP metadata" description="Removed as a whole block" checked={options.removeXmp} onChange={(v) => set({ removeXmp: v })} />
              <Switch id="o-iptc" label="Remove IPTC metadata" description="Removed as a whole block" checked={options.removeIptc} onChange={(v) => set({ removeIptc: v })} />
              <Switch id="o-c2pa" label="Remove C2PA Content Credentials" checked={options.removeC2pa} onChange={(v) => set({ removeC2pa: v })} />
              <Switch id="o-com" label="Remove comments & text chunks" description="JPEG/GIF comments, PNG text (incl. AI prompts), SVG comments" checked={options.removeComments} onChange={(v) => set({ removeComments: v })} />
              <Switch id="o-app" label="Remove other embedded data" description="Vendor blocks, private chunks, data after the image end, editor data in SVG" checked={options.removeOther} onChange={(v) => set({ removeOther: v })} />
              <Switch id="o-icc" label="Remove ICC color profile" description="May visibly change colors of wide-gamut images" checked={options.removeIcc} onChange={(v) => set({ removeIcc: v })} />
            </div>
          </div>
          <Notice tone="warning" icon={<AlertTriangle className="h-4 w-4" />}>
            Category toggles apply to EXIF. XMP and IPTC can repeat the same information — keep them enabled to be thorough. The verification report tells you
            if anything you removed is still present elsewhere.
          </Notice>
        </fieldset>
      )}

      <div className="rounded-xl bg-surface-2 px-3.5 py-3">
        <p className="text-[12.5px] font-medium">When the original format can’t be kept</p>
        <p className="mt-0.5 text-[12px] leading-snug text-muted">HEIC (and AVIF where the browser can’t encode it) must be re-encoded. Choose the output format:</p>
        <Segmented
          className="mt-2"
          ariaLabel="Fallback format"
          value={options.fallbackFormat}
          onChange={(fallbackFormat) => set({ fallbackFormat })}
          options={[
            { value: "png", label: "PNG (lossless)" },
            { value: "jpeg", label: "JPEG (smaller)" },
          ]}
        />
        <p className="mt-2 text-[11.5px] leading-snug text-subtle">Re-encoding may change color profiles and drops animation; transparency is lost with JPEG.</p>
      </div>
    </div>
  );
}
