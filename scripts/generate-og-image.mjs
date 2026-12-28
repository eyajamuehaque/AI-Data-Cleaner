/**
 * Generates public/og-image.png (link preview for social networks).
 * Usage: node scripts/generate-og-image.mjs
 * Requires Google Chrome (or set PW_CHANNEL=msedge).
 */
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const svg = await readFile(path.join(root, "public", "icon.svg"), "utf8");
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<html><body style="margin:0;box-sizing:border-box;width:1200px;height:630px;padding:80px;background:#fafafa;color:#18181b;font-family:'Segoe UI',system-ui,sans-serif;display:flex;flex-direction:column;justify-content:space-between">
  <div style="display:flex;align-items:center;gap:22px;font-size:40px;font-weight:600">
    <div style="width:76px;height:76px">${svg.replace("<svg ", '<svg width="76" height="76" ')}</div>AI Data Cleaner</div>
  <div style="font-size:84px;line-height:1.08;font-weight:700;letter-spacing:-2.5px">Remove hidden data<br><span style="color:#0f766e">from your photos.</span></div>
  <div style="font-size:32px;color:#52525b">Strip EXIF, GPS and AI metadata for free. Images stay on your device.</div>
</body></html>`);
await page.screenshot({ path: path.join(root, "public", "og-image.png") });
await browser.close();
