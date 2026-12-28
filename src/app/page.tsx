import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Cpu, EyeOff, FileCheck2, FileStack, Layers, Lock, MapPinOff, ScanSearch, ShieldCheck, WifiOff } from "lucide-react";
import { Workspace } from "@/components/workspace/Workspace";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { JsonLd } from "@/components/JsonLd";
import { SITE, pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({ title: SITE.title, description: SITE.description, path: "/" });

const STEPS = [
  { icon: ScanSearch, title: "Inspect", text: "See every EXIF, GPS, XMP, IPTC and C2PA field your images carry — with real values, never guesses." },
  { icon: EyeOff, title: "Clean", text: "Remove metadata losslessly, or choose exactly which categories to strip with Advanced Clean." },
  { icon: FileCheck2, title: "Verify", text: "Each cleaned file is parsed again from scratch and cross-checked by an independent parser." },
  { icon: FileStack, title: "Export", text: "Keep the original format or convert to PNG, JPEG, WebP, TIFF, BMP or PDF. Download one file or a ZIP." },
];

const FEATURES = [
  { icon: Lock, title: "100% local processing", text: "No uploads, no servers, no accounts. A strict security policy blocks the page from sending data anywhere." },
  { icon: Layers, title: "Lossless cleaning", text: "JPEG, PNG, WebP and GIF are cleaned without re-encoding — image data stays byte-for-byte identical." },
  { icon: MapPinOff, title: "Location protection", text: "GPS coordinates are found in EXIF and XMP and flagged before you share anything." },
  { icon: Cpu, title: "Fast on every device", text: "Heavy work runs in Web Workers, so the page stays responsive even with large batches." },
  { icon: WifiOff, title: "Works offline", text: "Install AI Data Cleaner as an app. After the first visit it keeps working without a connection." },
  { icon: ShieldCheck, title: "Honest reports", text: "Found, Not found, Not supported and Not inspected are always kept distinct." },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE.name,
  url: SITE.url,
  description: SITE.description,
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Any (web browser)",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  featureList: ["Remove EXIF metadata", "Remove GPS location", "Remove XMP and IPTC", "Verify cleaned files", "Convert to PNG, JPEG, WebP, PDF", "ZIP batch download"],
};

export default function HomePage() {
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebSite", name: SITE.name, url: SITE.url }} />
      <JsonLd data={jsonLd} />

      <section className="relative overflow-hidden">
        <div className="hero-grid pointer-events-none absolute inset-0" aria-hidden />
        <div className="pointer-events-none absolute left-1/2 top-[-12rem] h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-accent/10 blur-3xl" aria-hidden />
        <div className="relative mx-auto max-w-4xl px-4 pb-14 pt-16 text-center sm:px-6 sm:pb-20 sm:pt-24">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-[12.5px] font-medium text-muted shadow-sm">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden />
            100% Local Processing
          </span>
          <h1 className="mt-6 text-balance text-4xl font-semibold tracking-[-0.025em] sm:text-6xl sm:leading-[1.05]">
            Clean Your Images.
            <br />
            <span className="text-accent">Keep Your Privacy.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-[16px] leading-relaxed text-muted sm:text-[17px]">
            Free image metadata remover: strip EXIF data, GPS location and AI metadata from your photos, directly on your device. No uploads. No account.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href="#clean"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 text-[15px] font-medium text-accent-fg shadow-md transition-colors hover:bg-accent-hover sm:w-auto"
            >
              Clean Your Images
              <ArrowRight className="h-4 w-4" aria-hidden />
            </a>
            <Link
              href="/how-it-works"
              className="inline-flex h-12 w-full items-center justify-center rounded-xl border border-border bg-surface px-6 text-[15px] font-medium text-fg shadow-sm transition-colors hover:bg-surface-2 sm:w-auto"
            >
              Learn How It Works
            </Link>
          </div>
          <p className="mt-6 text-[14px] text-muted">
            Have a video?{" "}
            <Link href="/video" className="font-medium text-accent hover:underline">
              Remove video metadata
            </Link>
          </p>
          <p className="mt-6 text-[12.5px] text-subtle">Your Images. Your Device. Your Privacy.</p>
        </div>
      </section>

      <ErrorBoundary>
        <Workspace />
      </ErrorBoundary>

      <section aria-labelledby="how-h" className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-[12.5px] font-semibold uppercase tracking-wider text-accent">How it works</p>
          <h2 id="how-h" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            Four steps. Zero uploads.
          </h2>
        </div>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <s.icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <span className="font-mono text-[12px] text-subtle">0{i + 1}</span>
              </div>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="features-h" className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <p className="text-[12.5px] font-semibold uppercase tracking-wider text-accent">Features</p>
            <h2 id="features-h" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
              A privacy utility, not just a converter
            </h2>
          </div>
          <Link href="/features" className="inline-flex items-center gap-1 text-[14px] font-medium text-accent hover:underline">
            All features <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <div className="mt-8 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-surface p-6">
              <f.icon className="h-5 w-5 text-accent" aria-hidden />
              <h3 className="mt-3 font-semibold">{f.title}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="privacy-h" className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 rounded-3xl border border-border bg-surface p-6 shadow-md sm:p-10 lg:grid-cols-2">
          <div>
            <p className="text-[12.5px] font-semibold uppercase tracking-wider text-accent">Privacy</p>
            <h2 id="privacy-h" className="mt-2 text-2xl font-semibold tracking-tight">
              Your images are processed directly in your browser.
            </h2>
            <p className="mt-3 text-[14.5px] leading-relaxed text-muted">
              AI Data Cleaner does not upload your images to its servers. The website is only a set of static files; once loaded, every step — reading, scanning,
              cleaning, converting, PDF and ZIP creation — happens on your device.
            </p>
            <Link href="/privacy" className="mt-4 inline-flex items-center gap-1 text-[14px] font-medium text-accent hover:underline">
              Read the privacy policy <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <div className="rounded-2xl bg-surface-2 p-5">
            <h3 className="text-[14px] font-semibold">What metadata removal does not do</h3>
            <ul className="mt-3 space-y-2.5 text-[13.5px] leading-relaxed text-muted">
              <li>• It does not remove invisible watermarks embedded in the pixels.</li>
              <li>• It does not change how pixel-based AI-detection tools classify an image.</li>
              <li>• It does not alter what is visible in the picture — faces, street signs or reflections can still reveal information.</li>
            </ul>
            <p className="mt-4 text-[12.5px] text-subtle">AI Data Cleaner only reports what it can technically verify.</p>
          </div>
        </div>
      </section>
    </>
  );
}
