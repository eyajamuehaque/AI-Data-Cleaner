import { expect, test } from "@playwright/test";
import { guardNetwork, upload, waitForStage } from "./helpers";

async function expectNoHorizontalOverflow(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test("mobile: pages have no horizontal overflow", async ({ page }) => {
  for (const path of ["/", "/how-it-works", "/features", "/privacy", "/faq", "/about"]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
});

test("mobile: navigation menu, upload, clean, inspect and download", async ({ page, baseURL }) => {
  const net = guardNetwork(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.locator("#mobile-menu").getByRole("link", { name: "FAQ" })).toBeVisible();
  await page.getByRole("button", { name: "Close menu" }).click();

  await upload(page, ["photo-with-gps.jpg", "transparent.png"]);
  await waitForStage(page, 2, "scanned");
  await expectNoHorizontalOverflow(page);
  await page.getByTestId("clean-button").click();
  await waitForStage(page, 2, "cleaned");
  await expectNoHorizontalOverflow(page);

  await page.getByTestId("image-card").first().getByRole("button", { name: /Inspect/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Next image" }).click();
  await page.getByRole("tab", { name: /Verification/ }).click();
  await expect(page.getByText("Verification passed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();

  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
  expect(dl.suggestedFilename()).toBe("AI-Data-Cleaner-Export.zip");
  await expect(page.getByTestId("downloads")).toBeVisible();
  net.assertNoUploads(baseURL!);
});
