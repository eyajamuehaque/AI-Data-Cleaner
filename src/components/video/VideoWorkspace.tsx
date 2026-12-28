"use client";

import { useRef, useState } from "react";
import { Film, Lock, ShieldCheck, Trash2, Upload } from "lucide-react";
import type { VideoOptions } from "@/types/video";
import { LIMITS } from "@/lib/config";
import { run } from "@/lib/processing/engine";
import { cn } from "@/lib/utils/cn";
import { formatBytes } from "@/lib/utils/file-size";
import { VIDEO_ACCEPT, VIDEO_FORMATS } from "@/lib/video/formats";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Switch } from "../ui/Switch";
import { VideoCard, type VideoItem } from "./VideoCard";

export function VideoWorkspace() {
  const input = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  /** Videos are handled one at a time to keep memory and disk use low. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [items, setItems] = useState<VideoItem[]>([]);
  const [options, setOptions] = useState<VideoOptions>({ removeText: false });
  const [dragging, setDragging] = useState(false);

  const busy = items.some((i) => i.stage === "waiting" || i.stage === "scanning" || i.stage === "cleaning");
  const ready = items.filter((i) => i.stage === "scanned");

  const update = (id: string, patch: Partial<VideoItem>) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  const enqueue = (id: string, task: () => Promise<Partial<VideoItem>>) => {
    queue.current = queue.current.then(async () => {
      try {
        update(id, await task());
      } catch (e) {
        update(id, { stage: "failed", error: e instanceof Error ? e.message : "This video could not be processed." });
      }
    });
  };

  const scan = (item: VideoItem, opts: VideoOptions) =>
    enqueue(item.id, async () => {
      if (item.file.size > LIMITS.maxVideoBytes) throw new Error(`This video is larger than ${formatBytes(LIMITS.maxVideoBytes, 0)}.`);
      update(item.id, { stage: "scanning" });
      return { stage: "scanned", report: await run({ op: "video-scan", file: item.file, options: opts }) };
    });

  const add = (files: FileList | null) => {
    const added = Array.from(files ?? []).map((file): VideoItem => ({ id: `v${nextId.current++}`, file, stage: "waiting" }));
    if (!added.length) return;
    setItems((list) => [...list, ...added]);
    for (const item of added) scan(item, options);
  };

  const clean = () => {
    for (const item of ready) {
      update(item.id, { stage: "waiting" });
      enqueue(item.id, async () => {
        update(item.id, { stage: "cleaning" });
        return { stage: "cleaned", outcome: await run({ op: "video-clean", file: item.file, options }) };
      });
    }
  };

  /** Changing an option invalidates earlier results, so everything is scanned again. */
  const changeOptions = (next: VideoOptions) => {
    setOptions(next);
    const again = items.filter((i) => i.report).map((i): VideoItem => ({ id: i.id, file: i.file, stage: "waiting" }));
    setItems((list) => list.map((i) => again.find((a) => a.id === i.id) ?? i));
    for (const item of again) scan(item, next);
  };

  return (
    <section id="clean-video" aria-labelledby="video-h" className="mx-auto max-w-4xl scroll-mt-20 space-y-4 px-4 py-12 sm:px-6">
      <h2 id="video-h" className="text-xl font-semibold tracking-tight sm:text-2xl">
        Clean your videos
      </h2>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center rounded-2xl border-2 border-dashed px-5 text-center transition-colors",
          dragging ? "border-accent bg-accent-soft" : "border-border-strong bg-surface",
          items.length ? "py-6" : "py-12 sm:py-16",
        )}
      >
        <input
          ref={input}
          type="file"
          multiple
          accept={VIDEO_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          data-testid="video-input"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
        {items.length ? null : (
          <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
            <Upload className="h-6 w-6" aria-hidden />
          </span>
        )}
        <p className="text-[17px] font-semibold tracking-tight">{items.length ? "Add more videos" : "Drag & drop videos here"}</p>
        <Button size="lg" className="mt-4" onClick={() => input.current?.click()}>
          <Film className="h-[18px] w-[18px]" aria-hidden /> Choose videos
        </Button>
        <p className="mt-4 text-[12px] text-subtle">
          {VIDEO_FORMATS} · up to {formatBytes(LIMITS.maxVideoBytes, 0)} each
        </p>
        <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-muted">
          <Lock className="h-3.5 w-3.5 text-accent" aria-hidden />
          Files are opened locally and never uploaded
        </p>
      </div>

      {items.length ? (
        <>
          <Card className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="sm:max-w-sm">
              <Switch
                id="remove-text"
                checked={options.removeText}
                onChange={(removeText) => changeOptions({ removeText })}
                disabled={busy}
                label="Also remove subtitles and chapters"
                description="Some drones save GPS positions as subtitles."
              />
            </div>
            <div className="flex items-center gap-2">
              <Button size="lg" className="flex-1" onClick={clean} disabled={!ready.length || busy} data-testid="video-clean">
                <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
                Clean {ready.length} video{ready.length === 1 ? "" : "s"}
              </Button>
              <Button variant="ghost" onClick={() => setItems([])} disabled={busy}>
                <Trash2 className="h-4 w-4" aria-hidden /> Clear all
              </Button>
            </div>
          </Card>
          {items.map((item) => (
            <VideoCard key={item.id} item={item} busy={busy} onRemove={(id) => setItems((list) => list.filter((i) => i.id !== id))} />
          ))}
        </>
      ) : null}
    </section>
  );
}
