import { expect, type Download, type Page, type Request } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const FIXTURES = path.join(__dirname, "..", "fixtures");
export const fixture = (name: string) => path.join(FIXTURES, name);

/**
 * Records every network request the page makes. Used to prove that no image
 * data ever leaves the browser: only same-origin GETs for app assets are allowed.
 */
export function guardNetwork(page: Page) {
  const requests: Request[] = [];
  page.on("request", (r) => requests.push(r));
  return {
    requests,
    assertNoUploads(baseURL: string) {
      const origin = new URL(baseURL).origin;
      for (const r of requests) {
        const url = r.url();
        if (url.startsWith("blob:") || url.startsWith("data:")) continue;
        expect(new URL(url).origin, `request to foreign origin: ${url}`).toBe(origin);
        expect(r.method(), `non-GET request: ${r.method()} ${url}`).toBe("GET");
        expect(r.postDataBuffer(), `request with a body: ${url}`).toBeNull();
      }
    },
  };
}

export async function upload(page: Page, files: string[] | { name: string; mimeType: string; buffer: Buffer }[]) {
  const input = page.getByTestId("file-input").first();
  if (typeof files[0] === "string") await input.setInputFiles((files as string[]).map(fixture));
  else await input.setInputFiles(files as { name: string; mimeType: string; buffer: Buffer }[]);
}

export async function waitForStage(page: Page, count: number, stage: string) {
  await expect(page.locator(`[data-testid="image-card"][data-stage="${stage}"]`)).toHaveCount(count, { timeout: 60_000 });
}

export async function downloadBytes(download: Download): Promise<Uint8Array> {
  const p = await download.path();
  return new Uint8Array(await readFile(p!));
}

export function ascii(b: Uint8Array, start: number, len: number) {
  return Buffer.from(b.subarray(start, start + len)).toString("latin1");
}
