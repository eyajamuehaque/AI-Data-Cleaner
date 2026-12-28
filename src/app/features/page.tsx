import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import Link from "next/link";
import { Check } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";

export const metadata: Metadata = pageMetadata({
  title: "Features: EXIF Viewer, Remover & Converter | AI Data Cleaner",
  description: "Inspect, clean, verify and convert images locally: EXIF, GPS, XMP, IPTC and C2PA removal, lossless cleaning, PDF and ZIP export.",
  path: "/features",
});

const GROUPS = [
  {
    title: "Metadata scanner",
    items: [
      "EXIF: camera, lens, exposure, dates, software, serial numbers",
      "GPS coordinates with decimal position and altitude",
      "XMP: creator, rights, editing tools, history, AI source type",
      "IPTC: creator, copyright, captions, keywords, places",
      "ICC color profiles, comments, PNG text chunks",
      "C2PA Content Credentials detection",
      "Embedded thumbnails, maker notes, vendor blocks",
      "Raw file structure view (segments, chunks, boxes)",
    ],
  },
  {
    title: "Cleaning engine",
    items: [
      "Standard Clean: removes all supported metadata in one click",
      "Advanced Clean: choose GPS, camera, software, date/time, creator, XMP, IPTC, C2PA, comments, ICC",
      "Lossless for JPEG, PNG, WebP and GIF — no re-encoding",
      "Animation and transparency preserved",
      "Orientation kept so photos stay upright",
      "Independent verification of every output",
    ],
  },
  {
    title: "Video cleaner",
    items: [
      "MP4, MOV, M4V, 3GP, WebM and MKV",
      "Removes GPS location, dates, camera and software details, XMP and C2PA",
      "Removes action-camera data tracks from MP4 and MOV",
      "No re-encoding: picture and sound stay unchanged",
      "Every cleaned video is read again to verify the result",
    ],
  },
  {
    title: "Preview",
    items: ["Before/after comparison slider", "Zoom and pan up to 800%", "Dimension and file-size comparison", "Next / previous navigation across a batch"],
  },
  {
    title: "Export",
    items: [
      "Original format, PNG, JPEG, WebP, AVIF*, TIFF, BMP",
      "Quality presets: 100, 95, 90, 85, 80, 70%",
      "Resize by percentage or custom width/height with aspect lock",
      "Transparent, white or custom background",
      "PDF: A4, A3, Letter or fit-to-image, portrait/landscape, fit/fill/original, margins",
      "Download one file, a PDF, or everything as a ZIP with a processing report",
    ],
  },
  {
    title: "Privacy & platform",
    items: [
      "No uploads, no backend, no image analytics",
      "Content-Security-Policy blocks outgoing data",
      "Web Workers keep the interface responsive",
      "Installable PWA with offline support",
      "Works on Windows, macOS, Linux, Android, iPhone and iPad",
      "Light and dark themes",
    ],
  },
];

export default function FeaturesPage() {
  return (
    <>
      <PageHeader eyebrow="Features" title="Everything you need to share images safely">
        Built for people who care about what their files reveal — and want proof that it’s gone.
      </PageHeader>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-12 sm:px-6 md:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title} className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <h2 className="text-lg font-semibold tracking-tight">{g.title}</h2>
            <ul className="mt-4 space-y-2.5">
              {g.items.map((i) => (
                <li key={i} className="flex gap-2.5 text-[14px] leading-snug text-muted">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />
                  {i}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mx-auto max-w-6xl px-4 text-[12.5px] text-subtle sm:px-6">
        * WebP and AVIF export are offered only when your browser can encode them. AI Data Cleaner never advertises a format it cannot produce. See{" "}
        <Link href="/how-it-works" className="text-accent hover:underline">
          How It Works
        </Link>{" "}
        for limitations.
      </p>
    </>
  );
}
