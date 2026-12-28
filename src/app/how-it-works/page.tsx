import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import Link from "next/link";
import { PageHeader, Prose } from "@/components/layout/PageHeader";

export const metadata: Metadata = pageMetadata({
  title: "How to Remove EXIF Data Without Uploading | AI Data Cleaner",
  description: "How AI Data Cleaner inspects, removes and verifies image metadata entirely inside your browser — without uploading your images.",
  path: "/how-it-works",
});

const MATRIX = [
  ["JPEG", "Lossless: metadata segments removed, image data copied unchanged", "Original JPEG"],
  ["PNG / APNG", "Lossless: metadata chunks removed, image data unchanged, animation kept", "Original PNG"],
  ["WebP (incl. animated)", "Lossless: EXIF/XMP/vendor chunks removed, animation kept", "Original WebP"],
  ["GIF (incl. animated)", "Lossless: comments & application blocks removed, frames and looping kept", "Original GIF"],
  ["SVG", "Text cleaning: <metadata>, comments and editor data removed", "Original SVG"],
  ["BMP", "Cannot carry EXIF/XMP/IPTC; copied unchanged (re-encoded only to drop an ICC profile)", "Original BMP"],
  ["TIFF", "Re-encoded into a fresh, uncompressed TIFF with no metadata", "TIFF (lossless pixels)"],
  ["AVIF", "Re-encoded (container items can’t be removed safely)", "AVIF if the browser can encode it, otherwise PNG/JPEG"],
  ["HEIC / HEIF", "Decoded locally and re-encoded (browsers can’t write HEIC)", "PNG or JPEG (your choice)"],
];

export default function HowItWorksPage() {
  return (
    <>
      <PageHeader eyebrow="How it works" title="Metadata cleaning that never leaves your device">
        AI Data Cleaner is a set of static files. Once your browser has loaded them, all image processing happens locally.
      </PageHeader>
      <Prose>
        <h2>1. Opening a file</h2>
        <p>
          When you choose or drop an image, the browser gives the page access to that file on your device. AI Data Cleaner reads the first bytes to identify the
          real format from its <strong>file signature</strong> — not from the extension — and rejects files that aren’t supported images. It then decodes the
          image to create a small preview thumbnail, which also proves the file is a decodable image.
        </p>

        <h2>2. Scanning metadata</h2>
        <p>
          A format-aware parser walks the file’s structure — JPEG segments, PNG chunks, WebP RIFF chunks, GIF blocks, HEIF/AVIF boxes, TIFF directories or
          SVG XML — and records every metadata block it finds: EXIF (with GPS), XMP, IPTC, ICC color profiles, comments, PNG text chunks, embedded
          thumbnails, maker notes, C2PA Content Credentials and vendor data. Values are decoded and grouped into personal, camera, software, location,
          creation and provenance information.
        </p>
        <p>
          The report distinguishes <em>Found</em>, <em>Not found</em> (fully inspected and absent), <em>Not supported</em> (the format cannot carry it) and{" "}
          <em>Not inspected</em> (the file could not be fully parsed).
        </p>

        <h2>3. Cleaning</h2>
        <p>
          Wherever possible AI Data Cleaner removes metadata <strong>without re-encoding</strong>: the file is rebuilt from its original pieces, skipping the
          metadata blocks, while the compressed image data is copied byte for byte. That means no quality loss and preserved animation and transparency.
        </p>
        <p>
          When EXIF is partially kept (Advanced Clean) a new compact EXIF block is written containing only the tags you chose to keep. Embedded thumbnails
          and proprietary maker notes are always dropped, because thumbnails can show the un-cropped original. If a photo relies on the EXIF Orientation tag
          to display upright, that single tag is kept.
        </p>
        <div className="mt-5 overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[560px] text-left text-[13.5px]">
            <thead className="bg-surface-2 text-[12px] uppercase tracking-wider text-subtle">
              <tr>
                <th className="px-3 py-2 font-semibold">Format</th>
                <th className="px-3 py-2 font-semibold">How it is cleaned</th>
                <th className="px-3 py-2 font-semibold">Cleaned output</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {MATRIX.map(([f, how, out]) => (
                <tr key={f}>
                  <td className="whitespace-nowrap px-3 py-2 font-medium">{f}</td>
                  <td className="px-3 py-2 text-muted">{how}</td>
                  <td className="px-3 py-2 text-muted">{out}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>4. Verification</h2>
        <p>
          A successful clean is never assumed. The cleaned file is parsed again from scratch and compared against what you asked to remove. For JPEG, PNG,
          TIFF, HEIC and AVIF outputs it is also checked by an independent open-source parser (exifr). If anything you chose to remove is still present —
          for example GPS repeated inside an XMP block you decided to keep — the report says so plainly.
        </p>

        <h2>5. Export</h2>
        <p>
          Exporting in the original format at the original size uses the verified cleaned file as-is. Converting (PNG, JPEG, WebP, AVIF, TIFF, BMP) or
          resizing draws the image onto a canvas and encodes a new file, which is verified again. PDFs are assembled with pdf-lib and ZIP archives with JSZip
          — both running in your browser. Downloads are handed to your browser directly; on iPhone and iPad a Share option lets you save images to Photos.
        </p>

        <h2>Technical limitations</h2>
        <ul>
          <li>Browsers cannot encode GIF or HEIC. Animated GIFs can only be exported as GIF at their original size.</li>
          <li>Converting or re-encoding converts colors to sRGB and drops embedded color profiles, HDR gain maps and animation.</li>
          <li>WebP and AVIF export depend on your browser (Safari typically cannot encode WebP).</li>
          <li>Some iPhones and iPads limit canvas size to about 16.7 megapixels, which affects conversion of very large images.</li>
          <li>Multi-page TIFFs: only the first page is exported. 16-bit images are reduced to 8 bits per channel when re-encoded.</li>
          <li>C2PA manifests are detected and removed, but signatures are not validated.</li>
          <li>Metadata inside raster images embedded in SVG files is not inspected.</li>
          <li>Metadata removal does not remove invisible watermarks or change AI-detection results.</li>
        </ul>
        <p className="mt-8">
          <Link href="/#clean">Start cleaning your images →</Link>
        </p>
      </Prose>
    </>
  );
}
