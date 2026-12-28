import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import Link from "next/link";
import { PageHeader, Prose } from "@/components/layout/PageHeader";

export const metadata: Metadata = pageMetadata({
  title: "About AI Data Cleaner, the Private Image Metadata Remover",
  description: "AI Data Cleaner is a free, privacy-first tool for inspecting and removing image metadata locally in the browser.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <>
      <PageHeader eyebrow="About" title="Built on a simple principle: your files are yours">
        AI Data Cleaner helps you understand and control what your images reveal before you share them.
      </PageHeader>
      <Prose>
        <p>
          Every photo you take carries hidden information: where it was taken, when, on which device, and sometimes who you are. Most “online metadata
          removers” ask you to upload your photos to a server to clean them — which means handing the very data you want to protect to someone else.
        </p>
        <p>
          AI Data Cleaner takes the opposite approach. It is a web application that runs entirely in your browser. The server only delivers the app; it never sees
          your images.
        </p>
        <h2>Principles</h2>
        <ul>
          <li>
            <strong>Local by design.</strong> No uploads, no accounts, no tracking.
          </li>
          <li>
            <strong>Transparent.</strong> Every report distinguishes what was found, removed, preserved, unsupported or not inspected.
          </li>
          <li>
            <strong>Verified, not assumed.</strong> Cleaned files are re-checked independently before you download them.
          </li>
          <li>
            <strong>Honest about limits.</strong> Metadata removal is not watermark removal, and it doesn’t change how AI detectors judge pixels. We say so.
          </li>
          <li>
            <strong>Quality first.</strong> Images are only re-encoded when the format requires it or you ask for it.
          </li>
        </ul>
        <h2>Open technology</h2>
        <p>
          AI Data Cleaner is built with Next.js, React and TypeScript, and uses open-source libraries that run in the browser: exifr (independent verification),
          pdf-lib (PDF), JSZip (ZIP), UTIF.js (TIFF decoding) and libheif via heic-to (HEIC decoding).
        </p>
        <p className="mt-8">
          <Link href="/#clean">Clean your images →</Link>
        </p>
      </Prose>
    </>
  );
}
