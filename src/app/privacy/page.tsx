import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { PageHeader, Prose } from "@/components/layout/PageHeader";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy | AI Data Cleaner",
  description: "AI Data Cleaner processes images directly in your browser. Images, filenames and metadata are never uploaded, stored or tracked.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <>
      <PageHeader eyebrow="Privacy policy" title="Your images never leave your device">
        Your images are processed directly in your browser. AI Data Cleaner does not upload your images to its servers.
      </PageHeader>
      <Prose>
        <p className="text-[13px] text-subtle">Last updated: December 2026</p>

        <h2>Summary</h2>
        <ul>
          <li>Images are opened, analysed, cleaned, converted and packaged entirely in your browser.</li>
          <li>There is no upload endpoint, no image-processing server, no cloud storage and no database.</li>
          <li>We do not collect images, filenames, metadata values, GPS coordinates or any personal information.</li>
          <li>No analytics, advertising or tracking scripts are included.</li>
        </ul>

        <p>Videos are handled the same way as images: they are opened and cleaned in your browser and never uploaded.</p>

        <h2>How processing works</h2>
        <p>
          The website is hosted as static files (HTML, CSS, JavaScript, fonts and icons). When you select images, your browser grants the page temporary
          access to those files. All work — reading, metadata scanning, cleaning, verification, format conversion, PDF and ZIP generation — runs in your
          browser tab and in Web Workers on your device. Results are offered to you as downloads directly from memory.
        </p>

        <h2>Technical safeguards</h2>
        <ul>
          <li>
            <strong>Content-Security-Policy:</strong> the site instructs your browser to block the page from connecting to any other website
            (<code>connect-src &apos;self&apos;</code>). Even a bug could not send your image elsewhere.
          </li>
          <li>
            <strong>No third-party requests:</strong> fonts are self-hosted and all processing libraries (exifr, pdf-lib, JSZip, UTIF, libheif) are bundled
            with the site.
          </li>
          <li>
            <strong>No persistence:</strong> images live only in memory for the lifetime of the tab. Nothing is written to cookies, localStorage or
            IndexedDB. Closing the tab, or pressing “Clear all”, releases them.
          </li>
          <li>
            <strong>Offline cache:</strong> the optional service worker caches only the application’s own pages and static files so it can work offline. It
            never caches your images.
          </li>
          <li>
            <strong>No logging of content:</strong> the application does not log image contents, filenames or metadata.
          </li>
        </ul>

        <h2>What we store</h2>
        <p>
          The only thing stored on your device is your theme preference (light/dark) in localStorage, plus the cached application files if you use offline
          mode. Our hosting provider (Vercel) serves the static files and may keep standard technical server logs (such as IP address and requested URL) for
          security and operation, as any website host does. These logs never contain your images, because your images are never sent.
        </p>

        <h2>How to verify this yourself</h2>
        <ul>
          <li>Open your browser’s developer tools, switch to the Network tab and clean an image: you will see no upload request.</li>
          <li>
            Load the site, wait a few seconds, disconnect from the internet, then clean and export images: it keeps working. HEIC and TIFF need their decoder
            loaded once first, so open one such file before disconnecting.
          </li>
        </ul>

        <h2>Changes</h2>
        <p>
          If analytics are ever added, they will never receive images, filenames, EXIF values, GPS coordinates or personal metadata, and this policy will be
          updated before any change takes effect.
        </p>
      </Prose>
    </>
  );
}
