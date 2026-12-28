"use client";

import { useCallback, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils/cn";

type Mode = "compare" | "original" | "cleaned";

/**
 * Before/after comparison with zoom and pan. Both images share one transform
 * so the split line always compares the same pixels.
 */
export function BeforeAfterSlider({ before, after, alt }: { before: string; after: string; alt: string }) {
  const [split, setSplit] = useState(50);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [mode, setMode] = useState<Mode>("compare");
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: "split" | "pan"; x: number; y: number; px: number; py: number } | null>(null);

  const clampPan = useCallback(
    (x: number, y: number, z = zoom) => {
      const el = frame.current;
      if (!el || z <= 1) return { x: 0, y: 0 };
      const mx = (el.clientWidth * (z - 1)) / 2;
      const my = (el.clientHeight * (z - 1)) / 2;
      return { x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
    },
    [zoom],
  );

  const setZoomTo = (z: number) => {
    const nz = Math.max(1, Math.min(8, z));
    setZoom(nz);
    setPan((p) => clampPan(p.x, p.y, nz));
  };

  const splitFromEvent = (clientX: number) => {
    const el = frame.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    // Account for zoom/pan: map screen x to image-space percentage.
    const cx = r.left + r.width / 2 + pan.x;
    const imageX = (clientX - cx) / zoom + r.width / 2;
    setSplit(Math.max(0, Math.min(100, (imageX / r.width) * 100)));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    const onHandle = !!target.closest("[data-split-handle]");
    if (onHandle || (mode === "compare" && zoom === 1)) {
      drag.current = { kind: "split", x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
      splitFromEvent(e.clientX);
    } else if (zoom > 1) {
      drag.current = { kind: "pan", x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    } else return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "split") splitFromEvent(e.clientX);
    else setPan(clampPan(d.px + (e.clientX - d.x), d.py + (e.clientY - d.y)));
  };

  const endDrag = () => {
    drag.current = null;
  };

  const transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
  const showAfterClip = mode === "compare" ? `inset(0 0 0 ${split}%)` : mode === "cleaned" ? "inset(0)" : "inset(0 0 0 100%)";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Preview mode" className="flex gap-1 rounded-xl bg-surface-2 p-1">
          {(["compare", "original", "cleaned"] as Mode[]).map((m) => (
            <button
              key={m}
              role="tab"
              type="button"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cn("rounded-lg px-2.5 py-1 text-[12.5px] font-medium capitalize", mode === m ? "bg-surface text-fg shadow-sm" : "text-muted hover:text-fg")}
            >
              {m === "compare" ? "Before / After" : m}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Zoom out" onClick={() => setZoomTo(zoom / 1.5)} disabled={zoom <= 1} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-40">
            <Minus className="h-4 w-4" />
          </button>
          <span className="w-12 text-center text-[12px] tabular-nums text-muted">{Math.round(zoom * 100)}%</span>
          <button type="button" aria-label="Zoom in" onClick={() => setZoomTo(zoom * 1.5)} disabled={zoom >= 8} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-40">
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Reset zoom"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-fg"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        ref={frame}
        className={cn(
          "checker relative h-[46dvh] min-h-[220px] touch-none select-none overflow-hidden rounded-xl border border-border sm:h-[52dvh]",
          zoom > 1 ? "cursor-grab active:cursor-grabbing" : mode === "compare" ? "cursor-ew-resize" : "",
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          setZoomTo(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
        }}
        onDoubleClick={() => setZoomTo(zoom > 1 ? 1 : 2)}
      >
        <div className="absolute inset-0 origin-center transition-transform duration-75" style={{ transform }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={before} alt={`${alt} — original`} className="absolute inset-0 h-full w-full object-contain" draggable={false} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={after}
            alt={`${alt} — cleaned`}
            className="absolute inset-0 h-full w-full object-contain"
            style={{ clipPath: showAfterClip }}
            draggable={false}
          />
          {mode === "compare" ? (
            <div className="absolute inset-y-0 w-0" style={{ left: `${split}%` }}>
              <div className="absolute inset-y-0 -left-px w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.25)]" />
              <div
                data-split-handle
                className="absolute top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border border-black/10 bg-white text-zinc-700 shadow-md"
                style={{ transform: `translate(-50%, -50%) scale(${1 / zoom})` }}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
                  <path d="m9 6-6 6 6 6M15 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>
          ) : null}
        </div>
        {mode === "compare" ? (
          <>
            <span className="pointer-events-none absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">Original</span>
            <span className="pointer-events-none absolute right-2 top-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">Cleaned</span>
          </>
        ) : null}
      </div>

      {mode === "compare" ? (
        <label className="flex items-center gap-3 text-[12px] text-muted">
          <span className="shrink-0">Split</span>
          <input type="range" min={0} max={100} step={0.5} value={split} onChange={(e) => setSplit(Number(e.target.value))} className="w-full" aria-label="Comparison split position" />
        </label>
      ) : null}
      <p className="text-[11.5px] text-subtle">Double-click or use the buttons to zoom. Drag to pan when zoomed. Ctrl/⌘ + scroll also zooms.</p>
    </div>
  );
}
