import { run } from "./engine";

/**
 * Loads the processing code ahead of time so that images can be cleaned and
 * exported offline straight after the first visit. The HEIC and TIFF decoders
 * are large or rarely needed, so they still load on first use.
 */
export async function warmUp(): Promise<void> {
  await Promise.all([run({ op: "warm" }), import("jszip"), import("pdf-lib"), import("@/lib/metadata/svg-pipeline")]);
}
