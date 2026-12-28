import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Logo } from "./Logo";
import { DesktopNav, MobileNav } from "./Navigation";
import { ThemeToggle } from "./ThemeToggle";

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-bg/80 backdrop-blur-xl supports-[backdrop-filter]:bg-bg/65">
      <div className="relative mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="AI Data Cleaner home" className="rounded-lg">
          <Logo />
        </Link>
        <DesktopNav />
        <div className="flex items-center gap-1">
          <span className="mr-1 hidden items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[12px] font-medium text-muted lg:flex">
            <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden />
            Local only
          </span>
          <ThemeToggle />
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
