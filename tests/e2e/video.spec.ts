import { expect, test } from "@playwright/test";
import { downloadBytes, fixture, guardNetwork } from "./helpers";

test("videos are scanned, cleaned, playable and downloaded without any upload", async ({ page, baseURL }) => {
  const net = guardNetwork(page);
  await page.goto("/video");
  await page.getByTestId("video-input").setInputFiles(["video-with-gps.mp4", "video.webm", "photo.webp"].map(fixture));
  const cards = page.getByTestId("video-card");
  await expect(cards.nth(0)).toHaveAttribute("data-stage", "scanned");
  await expect(cards.nth(0)).toContainText("GPS location");
  await expect(cards.nth(2)).toContainText("Not a supported video");

  await page.getByText("Also remove subtitles and chapters", { exact: true }).click();
  await expect(cards.nth(1)).toHaveAttribute("data-stage", "scanned");
  await page.getByTestId("video-clean").click();
  for (const i of [0, 1]) {
    await expect(cards.nth(i)).toContainText("Cleaned & verified");
    await expect.poll(() => cards.nth(i).locator("video").evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(320);
  }

  const [download] = await Promise.all([page.waitForEvent("download"), cards.nth(0).getByTestId("video-download").click()]);
  expect(download.suggestedFilename()).toBe("video-with-gps-cleaned.mp4");
  const text = Buffer.from(await downloadBytes(download)).toString("latin1");
  for (const secret of ["Secret", "Jane", "GPS(52"]) expect(text).not.toContain(secret);
  net.assertNoUploads(baseURL!);
});
