/** Local ZIP creation with JSZip (lazy-loaded). */

export interface ZipEntry {
  name: string;
  data: Blob | string;
}

/** Already-compressed formats are stored; text and raw bitmaps are deflated. */
const STORE = /\.(jpe?g|png|webp|avif|gif|heic|pdf)$/i;

// Fixed timestamp so archives don't record when the export happened.
const FIXED_DATE = new Date(Date.UTC(2000, 0, 1, 0, 0, 0));

export async function createZip(entries: ZipEntry[], onProgress?: (percent: number) => void): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const e of entries) {
    zip.file(e.name, e.data, {
      date: FIXED_DATE,
      compression: STORE.test(e.name) ? "STORE" : "DEFLATE",
      compressionOptions: { level: 6 },
    });
  }
  return zip.generateAsync({ type: "blob", mimeType: "application/zip", streamFiles: true }, (meta) => onProgress?.(meta.percent));
}
