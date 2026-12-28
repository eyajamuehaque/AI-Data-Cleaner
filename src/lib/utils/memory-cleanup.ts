import type { UploadedImage } from "@/types/image";

/** Revoke every object URL owned by an image entry. */
export function revokeImageUrls(item: Pick<UploadedImage, "thumbUrl" | "displayUrl" | "cleaned">): void {
  const urls = [item.thumbUrl, item.displayUrl, item.cleaned?.url, item.cleaned?.previewUrl];
  for (const u of urls) if (u && u.startsWith("blob:")) URL.revokeObjectURL(u);
}

/** Run async jobs with bounded concurrency. One failure never stops the batch. */
export async function runPool<T>(items: T[], limit: number, job: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const i = next++;
      try {
        await job(items[i], i);
      } catch {
        // Errors are recorded per item by the job itself.
      }
    }
  });
  await Promise.all(workers);
}

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
