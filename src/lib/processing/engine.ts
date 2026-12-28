/**
 * Routes processing requests to a small pool of Web Workers, falling back to
 * the main thread when workers or OffscreenCanvas are unavailable.
 * Workers are terminated after a period of inactivity to free memory.
 */
import { processingConcurrency } from "../config";
import { decodeBitmap } from "../image/image-decoder";
import type { ImageFormat } from "@/types/image";
import type { WorkerEnvelope, WorkerReply, WorkerRequest, WorkerResponseMap } from "@/workers/protocol";

const IDLE_MS = 45_000;

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

class WorkerPool {
  private workers: Worker[] = [];
  private load: number[] = [];
  private pending = new Map<number, Pending & { worker: number }>();
  private nextId = 1;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private size: number) {}

  private spawn(index: number): Worker {
    const w = new Worker(new URL("../../workers/processing.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      this.load[p.worker] = Math.max(0, this.load[p.worker] - 1);
      if (e.data.ok) p.resolve(e.data.result);
      else {
        const err = new Error(e.data.error);
        if (e.data.name) err.name = e.data.name;
        p.reject(err);
      }
      this.scheduleIdle();
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      // Fail every request owned by this worker, then replace it.
      for (const [id, p] of this.pending) {
        if (p.worker === index) {
          this.pending.delete(id);
          p.reject(new Error("The processing worker stopped unexpectedly (possibly out of memory)."));
        }
      }
      w.terminate();
      this.workers[index] = undefined as unknown as Worker;
      this.load[index] = 0;
    };
    this.workers[index] = w;
    this.load[index] = 0;
    return w;
  }

  call<T>(req: WorkerRequest, transfer: Transferable[] = []): Promise<T> {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    let index = 0;
    for (let i = 0; i < this.size; i++) {
      if (!this.workers[i]) {
        index = i;
        break;
      }
      if ((this.load[i] ?? 0) < (this.load[index] ?? 0)) index = i;
    }
    const worker = this.workers[index] ?? this.spawn(index);
    const id = this.nextId++;
    this.load[index] = (this.load[index] ?? 0) + 1;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, worker: index });
      worker.postMessage({ id, req } satisfies WorkerEnvelope, transfer);
    });
  }

  private scheduleIdle() {
    if (this.pending.size) return;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.terminate(), IDLE_MS);
  }

  terminate() {
    for (const w of this.workers) w?.terminate();
    this.workers = [];
    this.load = [];
    for (const p of this.pending.values()) p.reject(new Error("Processing was cancelled."));
    this.pending.clear();
  }
}

let pool: WorkerPool | null = null;
let workersBroken = false;
let offscreenSupport: boolean | null = null;

function workersAvailable(): boolean {
  return !workersBroken && typeof window !== "undefined" && typeof Worker !== "undefined";
}

function offscreenAvailable(): boolean {
  if (offscreenSupport === null) {
    try {
      offscreenSupport = typeof OffscreenCanvas !== "undefined" && !!new OffscreenCanvas(1, 1).getContext("2d");
    } catch {
      offscreenSupport = false;
    }
  }
  return offscreenSupport;
}

function getPool(): WorkerPool {
  if (!pool) pool = new WorkerPool(processingConcurrency());
  return pool;
}

export function terminateWorkers() {
  pool?.terminate();
  pool = null;
}

async function mainThread<K extends WorkerRequest["op"]>(req: WorkerRequest): Promise<WorkerResponseMap[K]> {
  const { handle } = await import("@/workers/handlers");
  return (await handle(req)) as WorkerResponseMap[K];
}

/** Run a request, preferring a worker. */
export async function run<K extends WorkerRequest["op"]>(req: WorkerRequest & { op: K }): Promise<WorkerResponseMap[K]> {
  const needsCanvas = req.op === "render" || req.op === "probe";
  if (workersAvailable() && (!needsCanvas || offscreenAvailable())) {
    try {
      const transfer: Transferable[] = [];
      const r = req as WorkerRequest;
      if ((r.op === "render" || r.op === "probe") && typeof ImageBitmap !== "undefined" && r.source instanceof ImageBitmap) {
        transfer.push(r.source);
      }
      return await getPool().call<WorkerResponseMap[K]>(req, transfer);
    } catch (e) {
      if (e instanceof Error && /Failed to construct 'Worker'|SecurityError/i.test(e.message + e.name)) {
        workersBroken = true;
        return mainThread<K>(req);
      }
      throw e;
    }
  }
  return mainThread<K>(req);
}

/** Formats that must be decoded on the main thread (DOM / heic-to). */
export function needsMainThreadDecode(format: ImageFormat): boolean {
  return format === "heic" || format === "svg";
}

/** Prepare a render/probe source: decode on the main thread when required. */
export async function prepareSource(blob: Blob, format: ImageFormat): Promise<Blob | ImageBitmap> {
  return needsMainThreadDecode(format) ? decodeBitmap(blob, format) : blob;
}
