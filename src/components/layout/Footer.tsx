import Link from "next/link";
import { LogoMark } from "./Logo";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#clean", label: "Clean images" },
      { href: "/video", label: "Clean videos" },
      { href: "/how-it-works", label: "How it works" },
      { href: "/features", label: "Features" },
    ],
  },
  {
    title: "Trust",
    links: [
      { href: "/privacy", label: "Privacy policy" },
      { href: "/faq", label: "FAQ" },
      { href: "/about", label: "About" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="mt-24 border-t border-border bg-surface/50">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.6fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2">
            <LogoMark />
            <span className="font-semibold tracking-tight">AI Data Cleaner</span>
          </div>
          <p className="mt-3 max-w-sm text-[13.5px] leading-relaxed text-muted">
            Your Images. Your Device. Your Privacy. Images are processed directly in your browser — AI Data Cleaner does not upload your images to its servers.
          </p>
        </div>
        {COLUMNS.map((c) => (
          <div key={c.title}>
            <p className="text-[12px] font-semibold uppercase tracking-wider text-subtle">{c.title}</p>
            <ul className="mt-3 space-y-2">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-[13.5px] text-muted transition-colors hover:text-fg">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-6xl px-4 py-5 text-[12px] text-subtle sm:px-6">
          Metadata removal is not the same as removing invisible watermarks or changing AI-detection results. AI Data Cleaner only removes what it can verify.
        </p>
      </div>
    </footer>
  );
}
