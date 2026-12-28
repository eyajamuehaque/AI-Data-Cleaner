import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { ChevronDown } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { JsonLd } from "@/components/JsonLd";
import { FAQ } from "@/content/faq";

export const metadata: Metadata = pageMetadata({
  title: "EXIF & Image Metadata FAQ | AI Data Cleaner",
  description: "Answers about image metadata, EXIF, XMP, C2PA Content Credentials, AI labels, privacy, mobile support, formats and quality.",
  path: "/faq",
});

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a.join(" ") } })),
};

export default function FaqPage() {
  return (
    <>
      <JsonLd data={jsonLd} />
      <PageHeader eyebrow="FAQ" title="Frequently asked questions">
        Honest answers — including what metadata removal can’t do.
      </PageHeader>
      <div className="mx-auto max-w-3xl space-y-2.5 px-4 py-12 sm:px-6">
        {FAQ.map((f, i) => (
          <details key={f.q} className="group rounded-2xl border border-border bg-surface shadow-sm open:shadow-md" open={i === 0}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
              {f.q}
              <ChevronDown className="h-4 w-4 shrink-0 text-subtle transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="space-y-3 px-5 pb-5 text-[14.5px] leading-relaxed text-muted">
              {f.a.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </>
  );
}
