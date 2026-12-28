import { expect, test } from "@playwright/test";
import { downloadBytes, upload, waitForStage } from "./helpers";

const PAGES = ["/", "/video", "/how-it-works", "/features", "/privacy", "/faq", "/about"];

test.use({ actionTimeout: 10_000 });

test("every page is indexable, with unique titles, matching canonicals and a share image", async ({ request, page }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  const locs = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].replace(/\/$/, ""));
  expect(locs).toHaveLength(PAGES.length);
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Allow: /");
  expect(robots).toContain("/sitemap.xml");

  const titles = new Set<string>();
  for (const path of PAGES) {
    await page.goto(path);
    titles.add(await page.title());
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    const canonical = (await page.locator('link[rel="canonical"]').getAttribute("href"))!.replace(/\/$/, "");
    expect(locs).toContain(canonical);
    expect(new URL(canonical).pathname).toBe(path);
    expect((await page.locator('meta[property="og:url"]').getAttribute("content"))!.replace(/\/$/, "")).toBe(canonical);
    const image = await page.locator('meta[property="og:image"]').getAttribute("content");
    const u = new URL(image!);
    const res = await request.get(u.pathname + u.search);
    expect(res.headers()["content-type"]).toBe("image/png");
    for (const json of await page.locator('script[type="application/ld+json"]').allTextContents()) JSON.parse(json);
  }
  expect(titles.size).toBe(PAGES.length);
  expect((await request.get("/no-such-page")).status()).toBe(404);
});

test("security headers are sent and the browser blocks data leaving for other sites", async ({ page }) => {
  const res = await page.goto("/");
  const h = res!.headers();
  expect(h["content-security-policy"]).toContain("connect-src 'self'");
  expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-powered-by"]).toBeUndefined();
  const blocked = await page.evaluate(async () => {
    const violation = new Promise<string>((r) => document.addEventListener("securitypolicyviolation", (e) => r(e.effectiveDirective), { once: true }));
    await fetch("https://example.com/", { method: "POST", body: "x" }).catch(() => undefined);
    return violation;
  });
  expect(blocked).toBe("connect-src");
});

test("first visit, then disconnected: clean, convert, PDF and ZIP all run on the device", async ({ page, context }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => document.documentElement.dataset.offlineReady === "true");
  await context.setOffline(true);

  await upload(page, ["photo-with-gps.jpg", "transparent.png", "drawing.svg"]);
  await waitForStage(page, 3, "scanned");
  await page.getByTestId("clean-button").click();
  await waitForStage(page, 3, "cleaned");
  const [zip] = await Promise.all([page.waitForEvent("download"), page.getByTestId("zip-button").click()]);
  expect(Buffer.from(await downloadBytes(zip)).subarray(0, 2).toString()).toBe("PK");
  await page.getByRole("radiogroup", { name: "Output format" }).getByRole("radio", { name: /^PDF/ }).click();
  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-button").click()]);
  expect(Buffer.from(await downloadBytes(pdf)).subarray(0, 5).toString()).toBe("%PDF-");
});
