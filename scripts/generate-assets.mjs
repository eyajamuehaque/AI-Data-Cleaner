/**
 * Generates PWA icons (from public/icon.svg) and end-to-end test fixtures.
 *
 * Fixtures are real images encoded by the browser, into which known metadata
 * (EXIF with GPS, XMP, IPTC, comments, PNG text, ...) is injected using the
 * independent test builders. Usage: node scripts/generate-assets.mjs
 * Requires Google Chrome (or set PW_CHANNEL=msedge).
 */
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  SAMPLE_XMP,
  animatedGif,
  ascii,
  cat,
  jpegSegment,
  pngChunk,
  riffChunk,
  sampleApp13,
  sampleExif,
} from "../tests/helpers/builders.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fixtures = path.join(root, "tests", "fixtures");
const icons = path.join(root, "public", "icons");
await mkdir(fixtures, { recursive: true });
await mkdir(icons, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage();

/* ----------------------------------------------------------------- icons */
const svg = await readFile(path.join(root, "public", "icon.svg"), "utf8");
async function renderIcon(size, { maskable = false, padding = 0 } = {}) {
  await page.setViewportSize({ width: size, height: size });
  const inner = size - padding * 2;
  const bg = maskable ? "#0f766e" : "transparent";
  await page.setContent(
    `<html><body style="margin:0;background:${bg};display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px">
      <div style="width:${inner}px;height:${inner}px">${svg.replace("<svg ", `<svg width="${inner}" height="${inner}" `)}</div></body></html>`,
  );
  return page.screenshot({ omitBackground: !maskable, clip: { x: 0, y: 0, width: size, height: size } });
}
await writeFile(path.join(icons, "icon-192.png"), await renderIcon(192));
await writeFile(path.join(icons, "icon-512.png"), await renderIcon(512));
await writeFile(path.join(icons, "maskable-512.png"), await renderIcon(512, { maskable: true, padding: 80 }));
await writeFile(path.join(icons, "apple-touch-icon.png"), await renderIcon(180, { maskable: true, padding: 18 }));
console.log("icons written");

/* -------------------------------------------------------------- fixtures */
await page.setContent("<html><body></body></html>");
async function encode(width, height, type, quality, drawAlpha) {
  const b64 = await page.evaluate(
    async ({ width, height, type, quality, drawAlpha }) => {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d");
      if (!drawAlpha) {
        const g = ctx.createLinearGradient(0, 0, width, height);
        g.addColorStop(0, "#0ea5e9");
        g.addColorStop(1, "#f59e0b");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.fillStyle = "rgba(220, 38, 38, 0.85)";
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, Math.min(width, height) / 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#111";
      ctx.font = `${Math.round(height / 8)}px sans-serif`;
      ctx.fillText("MetaClean", width * 0.1, height * 0.2);
      const blob = await new Promise((r) => c.toBlob(r, type, quality));
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    },
    { width, height, type, quality, drawAlpha },
  );
  return new Uint8Array(Buffer.from(b64, "base64"));
}

// JPEG with EXIF (incl. GPS, thumbnail, maker note), XMP, IPTC and a comment.
{
  const jpg = await encode(1200, 800, "image/jpeg", 0.9, false);
  const exif = jpegSegment(0xe1, cat(ascii("Exif\0\0"), sampleExif({ orientation: 1 })));
  const xmp = jpegSegment(0xe1, cat(ascii("http://ns.adobe.com/xap/1.0/\0"), ascii(SAMPLE_XMP)));
  const iptc = jpegSegment(0xed, sampleApp13());
  const com = jpegSegment(0xfe, ascii("Shot at grandma's house"));
  // Insert right after SOI (and after the browser's JFIF APP0 if present).
  let at = 2;
  if (jpg[2] === 0xff && jpg[3] === 0xe0) at = 4 + ((jpg[4] << 8) | jpg[5]);
  const out = cat(jpg.subarray(0, at), exif, xmp, iptc, com, jpg.subarray(at));
  await writeFile(path.join(fixtures, "photo-with-gps.jpg"), out);
  // Second JPEG with orientation 6 and no GPS.
  const exif2 = jpegSegment(0xe1, cat(ascii("Exif\0\0"), sampleExif({ orientation: 6 })));
  await writeFile(path.join(fixtures, "rotated.jpg"), cat(jpg.subarray(0, at), exif2, jpg.subarray(at)));
}

// Transparent PNG with text chunks (incl. AI parameters), XMP and EXIF.
{
  const png = await encode(400, 300, "image/png", 1, true);
  const ihdrEnd = 8 + 25;
  const extra = cat(
    pngChunk("eXIf", sampleExif({ orientation: 1 })),
    pngChunk("tEXt", cat(ascii("parameters\0"), ascii("a red circle, Steps: 20, Sampler: Euler a, Seed: 42"))),
    pngChunk("tEXt", cat(ascii("Author\0"), ascii("Jane Photographer"))),
    pngChunk("iTXt", cat(ascii("XML:com.adobe.xmp\0"), new Uint8Array([0, 0]), ascii("\0\0"), ascii(SAMPLE_XMP))),
  );
  await writeFile(path.join(fixtures, "transparent.png"), cat(png.subarray(0, ihdrEnd), extra, png.subarray(ihdrEnd)));
}

// WebP converted to the extended format with EXIF + XMP chunks.
{
  const webp = await encode(640, 480, "image/webp", 0.85, false);
  let o = 12;
  const chunks = [];
  while (o + 8 <= webp.length) {
    const fourcc = Buffer.from(webp.subarray(o, o + 4)).toString("latin1");
    const size = webp[o + 4] | (webp[o + 5] << 8) | (webp[o + 6] << 16) | (webp[o + 7] << 24);
    chunks.push({ fourcc, data: webp.subarray(o + 8, o + 8 + size) });
    o += 8 + size + (size & 1);
  }
  const image = chunks.filter((c) => c.fourcc !== "VP8X");
  const vp8x = new Uint8Array(10);
  vp8x[0] = 0x08 | 0x04;
  const w = 640 - 1;
  const h = 480 - 1;
  vp8x.set([w & 255, (w >> 8) & 255, (w >> 16) & 255, h & 255, (h >> 8) & 255, (h >> 16) & 255], 4);
  const body = cat(
    riffChunk("VP8X", vp8x),
    ...image.map((c) => riffChunk(c.fourcc, c.data)),
    riffChunk("EXIF", sampleExif({ orientation: 1 })),
    riffChunk("XMP ", ascii(SAMPLE_XMP)),
  );
  const header = cat(ascii("RIFF"), new Uint8Array(4), ascii("WEBP"));
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  await writeFile(path.join(fixtures, "photo.webp"), cat(header, body));
}

await writeFile(path.join(fixtures, "animated.gif"), animatedGif(true));
await writeFile(path.join(fixtures, "not-an-image.jpg"), ascii("This is plain text pretending to be a JPEG."));
await writeFile(
  path.join(fixtures, "drawing.svg"),
  ascii(`<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Adobe Illustrator 27.0.0, SVG Export Plug-In -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" width="200" height="120" viewBox="0 0 200 120" sodipodi:docname="secret-client-logo.svg" inkscape:export-filename="C:\\Users\\jane\\Desktop\\logo.png">
  <metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/"><rdf:Description><dc:creator>Jane Photographer</dc:creator></rdf:Description></rdf:RDF></metadata>
  <sodipodi:namedview id="nv" pagecolor="#ffffff"/>
  <rect x="10" y="10" width="180" height="100" rx="16" fill="#0f766e"/>
  <circle cx="100" cy="60" r="30" fill="#fff"/>
</svg>`),
);
console.log("fixtures written");
await browser.close();
