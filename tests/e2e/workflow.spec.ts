import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import exifr from "exifr";
import { readFile } from "node:fs/promises";
import { scanBytes } from "@/lib/metadata/pipeline";
import { ascii, downloadBytes, fixture, guardNetwork, upload, waitForStage } from "./helpers";

test.describe("upload → scan → clean → verify → export", () => {
  test("JPEG with GPS: scan shows real values, clean verifies, downloads contain no metadata", async ({ page, baseURL }) => {
    const net = guardNetwork(page);
    await page.goto("/");
    await upload(page, ["photo-with-gps.jpg"]);
    await waitForStage(page, 1, "scanned");

    const card = page.getByTestId("image-card").first();
    await expect(card.getByText("GPS", { exact: true })).toBeVisible();

    // Inspect: real metadata values
    await card.getByRole("button", { name: /Inspect/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Metadata Analysis")).toBeVisible();
    await expect(dialog.getByText(/^52\.52/)).toBeVisible();
    await dialog.getByRole("button", { name: /Camera Information/ }).click();
    await expect(dialog.getByText("TestCam")).toBeVisible();
    await expect(dialog.getByText(/Firefly/).first()).toBeVisible();
    await dialog.getByRole("button", { name: "Close", exact: true }).click();

    // Clean (standard)
    await page.getByTestId("clean-button").click();
    await waitForStage(page, 1, "cleaned");
    await expect(card.getByText("Cleaned & verified")).toBeVisible();

    // Verification tab
    await card.getByRole("button", { name: /Inspect/ }).click();
    await page.getByRole("tab", { name: /Verification/ }).click();
    await expect(page.getByText("Verification passed", { exact: true })).toBeVisible();
    await expect(page.getByText(/Independent check \(exifr\)/)).toBeVisible();
    await page.getByRole("tab", { name: /Preview/ }).click();
    await expect(page.getByLabel("Comparison split position")).toBeVisible();
    await page.getByRole("button", { name: "Close", exact: true }).click();

    // Download in original format (lossless cleaned file)
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
    expect(dl.suggestedFilename()).toBe("photo-with-gps-cleaned.jpg");
    const bytes = await downloadBytes(dl);
    const { report } = await scanBytes(bytes, "jpeg");
    expect(report.blocks.gps.status).toBe("not-found");
    expect(report.blocks.xmp.status).toBe("not-found");
    expect(report.blocks.iptc.status).toBe("not-found");
    expect(report.blocks.comment.status).toBe("not-found");
    expect(report.blocks.exif.status).toBe("not-found");
    const independent = await exifr.parse(Buffer.from(bytes), { gps: true, xmp: true, iptc: true }).catch(() => undefined);
    expect(independent?.latitude).toBeUndefined();
    expect(independent?.Make).toBeUndefined();

    // Image data identical to the original (lossless): compare from SOS to end.
    const original = new Uint8Array(await readFile(fixture("photo-with-gps.jpg")));
    const sos = (b: Uint8Array) => {
      for (let i = 2; i < b.length - 1; i++) if (b[i] === 0xff && b[i + 1] === 0xda) return i;
      return -1;
    };
    expect(Buffer.from(bytes.subarray(sos(bytes))).equals(Buffer.from(original.subarray(sos(original))))).toBe(true);

    // PNG export
    const [png] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as PNG" }).click()]);
    const pngBytes = await downloadBytes(png);
    expect(pngBytes[0]).toBe(0x89);
    expect(ascii(pngBytes, 1, 3)).toBe("PNG");
    expect(new DataView(pngBytes.buffer, pngBytes.byteOffset).getUint32(16)).toBe(1200);
    expect((await scanBytes(pngBytes, "png")).report.fields.length).toBe(0);

    // WebP export
    const [webp] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as WebP" }).click()]);
    const webpBytes = await downloadBytes(webp);
    expect(ascii(webpBytes, 0, 4)).toBe("RIFF");
    expect(ascii(webpBytes, 8, 4)).toBe("WEBP");
    expect((await scanBytes(webpBytes, "webp")).report.blocks.exif.status).toBe("not-found");

    // PDF export
    const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as PDF" }).click()]);
    const pdfBytes = await downloadBytes(pdf);
    const pdfText = Buffer.from(pdfBytes).toString("latin1");
    expect(pdfText.startsWith("%PDF-")).toBe(true);
    expect(pdfText).toContain("/Image");
    expect(pdfText).not.toContain("/Producer");
    expect(pdfText).not.toContain("/CreationDate");

    net.assertNoUploads(baseURL!);
  });

  test("multiple images → ZIP with sensible names and processing report", async ({ page, baseURL }) => {
    const net = guardNetwork(page);
    await page.goto("/");
    await upload(page, ["photo-with-gps.jpg", "transparent.png", "photo.webp", "animated.gif"]);
    await waitForStage(page, 4, "scanned");
    await page.getByTestId("clean-button").click();
    await waitForStage(page, 4, "cleaned");
    await expect(page.getByText("Cleaned & verified")).toHaveCount(4);

    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("zip-button").click()]);
    expect(dl.suggestedFilename()).toBe("AI-Data-Cleaner-Export.zip");
    const zip = await JSZip.loadAsync(await downloadBytes(dl));
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual(["animated-cleaned.gif", "photo-cleaned.webp", "photo-with-gps-cleaned.jpg", "processing-report.txt", "transparent-cleaned.png"]);
    const report = await zip.file("processing-report.txt")!.async("string");
    expect(report).toContain("Verification: PASSED");
    expect(report).not.toContain("FAILED");

    // Animated GIF keeps both frames; transparent PNG keeps its alpha channel and pixels.
    const gif = await zip.file("animated-cleaned.gif")!.async("uint8array");
    const gifScan = await scanBytes(gif, "gif");
    expect(gifScan.flags.frameCount).toBe(2);
    expect(gifScan.report.blocks.comment.status).toBe("not-found");
    const png = await zip.file("transparent-cleaned.png")!.async("uint8array");
    const pngScan = await scanBytes(png, "png");
    expect(pngScan.flags.hasAlpha).toBe(true);
    expect(pngScan.report.blocks.text.status).toBe("not-found");
    expect(pngScan.report.blocks.xmp.status).toBe("not-found");

    // Batch export using the same format (PNG) for all
    await page.getByRole("radiogroup", { name: "Output format" }).getByRole("radio", { name: /^PNG/ }).click();
    const [dl2] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
    const zip2 = await JSZip.loadAsync(await downloadBytes(dl2));
    expect(Object.keys(zip2.files).filter((n) => n.endsWith(".png"))).toHaveLength(4);

    net.assertNoUploads(baseURL!);
  });

  test("transparent PNG → WebP keeps transparency; → JPEG warns about it", async ({ page }) => {
    await page.goto("/");
    await upload(page, ["transparent.png"]);
    await waitForStage(page, 1, "scanned");
    await page.getByTestId("clean-button").click();
    await waitForStage(page, 1, "cleaned");

    await page.getByRole("radiogroup", { name: "Output format" }).getByRole("radio", { name: /^JPEG/ }).click();
    await expect(page.getByText(/Transparency will be lost/)).toBeVisible();

    const [webp] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as WebP" }).click()]);
    const bytes = await downloadBytes(webp);
    const alpha = await page.evaluate(async (arr) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(arr)], { type: "image/webp" }));
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      const ctx = c.getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      return ctx.getImageData(2, 2, 1, 1).data[3];
    }, Array.from(bytes));
    expect(alpha).toBe(0);
  });

  test("SVG: metadata, comments and editor data are removed as text", async ({ page }) => {
    await page.goto("/");
    await upload(page, ["drawing.svg"]);
    await waitForStage(page, 1, "scanned");
    await page.getByTestId("clean-button").click();
    await waitForStage(page, 1, "cleaned");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
    const text = Buffer.from(await downloadBytes(dl)).toString("utf8");
    expect(text).toContain("<rect");
    expect(text).not.toContain("metadata");
    expect(text).not.toContain("Illustrator");
    expect(text).not.toContain("secret-client-logo");
    expect(text).not.toContain("sodipodi");
  });

  test("advanced clean that keeps XMP is reported honestly as not fully removed", async ({ page }) => {
    await page.goto("/");
    await upload(page, ["photo-with-gps.jpg"]);
    await waitForStage(page, 1, "scanned");
    await page.getByRole("radio", { name: "Advanced Clean" }).click();
    await page.getByText("Remove XMP metadata").click();
    await page.getByTestId("clean-button").click();
    await waitForStage(page, 1, "cleaned");
    await expect(page.getByText("Cleaned — check report")).toBeVisible();
  });

  test("unsupported and fake files are rejected with a clear error", async ({ page }) => {
    await page.goto("/");
    await upload(page, [
      { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
      { name: "fake.jpg", mimeType: "image/jpeg", buffer: await readFile(fixture("not-an-image.jpg")) },
      { name: "empty.png", mimeType: "image/png", buffer: Buffer.alloc(0) },
    ]);
    await waitForStage(page, 3, "failed");
    const cards = page.getByTestId("image-card");
    await expect(cards.getByText(/not a supported image/)).toBeVisible();
    await expect(cards.getByText(/Unsupported or unrecognised image format/)).toBeVisible();
    await expect(cards.getByText(/The file is empty/)).toBeVisible();
  });

  test("large 24 MP image is processed and exported", async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto("/");
    const b64 = await page.evaluate(async () => {
      const c = new OffscreenCanvas(6000, 4000);
      const ctx = c.getContext("2d")!;
      const g = ctx.createLinearGradient(0, 0, 6000, 4000);
      g.addColorStop(0, "#123");
      g.addColorStop(1, "#fa0");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 6000, 4000);
      const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.85 });
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    });
    await upload(page, [{ name: "large.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") }]);
    await waitForStage(page, 1, "scanned");
    await expect(page.getByText("6000×4000").first()).toBeVisible();
    await page.getByTestId("clean-button").click();
    await waitForStage(page, 1, "cleaned");
    // Resize to 50 % and export as JPEG
    await page.getByRole("radio", { name: "50%" }).click();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download as JPG" }).click()]);
    const bytes = await downloadBytes(dl);
    expect(bytes[0]).toBe(0xff);
    const scan = await scanBytes(bytes, "jpeg");
    expect(scan.width).toBe(3000);
    expect(scan.height).toBe(2000);
  });

  test("works offline after the first load", async ({ page, context }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    // Warm the worker chunk while online.
    await upload(page, ["rotated.jpg"]);
    await waitForStage(page, 1, "scanned");
    await context.setOffline(true);
    await upload(page, ["photo-with-gps.jpg"]);
    await waitForStage(page, 2, "scanned");
    await page.getByTestId("clean-button").click();
    await waitForStage(page, 2, "cleaned");
    await context.setOffline(false);
  });

  test("clear all asks for confirmation and empties the workspace", async ({ page }) => {
    await page.goto("/");
    await upload(page, ["rotated.jpg"]);
    await waitForStage(page, 1, "scanned");
    await page.getByTestId("clear-all").click();
    await expect(page.getByRole("dialog", { name: "Clear all images?" })).toBeVisible();
    await page.getByRole("button", { name: "Clear all", exact: true }).last().click();
    await expect(page.getByTestId("image-card")).toHaveCount(0);
    await expect(page.getByText("Drag & drop images here")).toBeVisible();
  });
});
