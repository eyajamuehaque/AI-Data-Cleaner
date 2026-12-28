/// <reference lib="webworker" />
/**
 * AI Data Cleaner processing worker. Runs metadata scanning, cleaning, verification
 * and canvas rendering off the main thread. It performs no network requests.
 */
import { handle } from "./handlers";
import type { WorkerEnvelope, WorkerReply } from "./protocol";

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<WorkerEnvelope>) => {
  const { id, req } = event.data;
  try {
    const result = await handle(req);
    const transfer: Transferable[] = [];
    if (result && typeof result === "object" && "kind" in result && result.kind === "bytes") {
      transfer.push(result.bytes.buffer as ArrayBuffer);
    }
    ctx.postMessage({ id, ok: true, result } satisfies WorkerReply, transfer);
  } catch (e) {
    const err = e instanceof Error ? e : new Error("Processing failed.");
    const message = err instanceof RangeError ? "Insufficient device memory to process this image." : err.message;
    ctx.postMessage({ id, ok: false, error: message, name: err.name } satisfies WorkerReply);
  }
};
