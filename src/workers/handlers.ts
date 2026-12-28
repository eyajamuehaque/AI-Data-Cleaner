/**
 * Request handlers shared by the Web Worker and the main-thread fallback.
 */
import { decodeBitmap } from "@/lib/image/image-decoder";
import { fitWithin, renderImage } from "@/lib/image/render";
import { cleanImageBytes, scanBytes, verifyBytes } from "@/lib/metadata/pipeline";
import { cleanVideo, scanVideo } from "@/lib/video";
import type { ImageFormat } from "@/types/image";
import type { ProbeResult, WorkerRequest, WorkerResponseMap } from "./protocol";

async function bytesOf(b: Blob): Promise<Uint8Array> {
  return new Uint8Array(await b.arrayBuffer());
}

async function toBitmap(source: Blob | ImageBitmap, format: ImageFormat) {
  return source instanceof Blob ? decodeBitmap(source, format) : source;
}

export async function handle(req: WorkerRequest): Promise<WorkerResponseMap[keyof WorkerResponseMap]> {
  switch (req.op) {
    case "warm":
      await import("exifr"); // lazy dependency of the verifier
      return null;
    case "scan":
      return scanBytes(await bytesOf(req.file), req.format);
    case "clean":
      return cleanImageBytes(await bytesOf(req.file), req.format, req.options);
    case "verify":
      return verifyBytes(await bytesOf(req.file), req.format, req.options, req.original, req.reencoded);
    case "video-scan":
      return scanVideo(req.file, req.options);
    case "video-clean":
      return cleanVideo(req.file, req.options);
    case "render": {
      const bmp = await toBitmap(req.source, req.format);
      try {
        let { width, height } = req.opts;
        if (req.fit) ({ width, height } = fitWithin(bmp.width, bmp.height, req.fit));
        if (!width || !height) ({ width, height } = { width: bmp.width, height: bmp.height });
        const r = await renderImage(bmp, { ...req.opts, width, height });
        return { ...r, width, height };
      } finally {
        bmp.close();
      }
    }
    case "probe": {
      const bmp = await toBitmap(req.source, req.format);
      try {
        const result: ProbeResult = {
          width: bmp.width,
          height: bmp.height,
          thumb: (await renderImage(bmp, { ...fitWithin(bmp.width, bmp.height, req.thumbEdge), target: "png", quality: 1, background: null })).blob,
        };
        if (req.displayEdge) {
          result.display = (
            await renderImage(bmp, { ...fitWithin(bmp.width, bmp.height, req.displayEdge), target: "png", quality: 1, background: null })
          ).blob;
        }
        return result;
      } finally {
        bmp.close();
      }
    }
  }
}
