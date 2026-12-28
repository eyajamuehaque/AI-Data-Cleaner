import { cn } from "@/lib/utils/cn";

/** AI Data Cleaner mark: a rounded frame with a sweep line — an image being wiped clean. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("h-7 w-7", className)} aria-hidden>
      <defs>
        <linearGradient id="mc-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14b8a6" />
          <stop offset="1" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#mc-g)" />
      <path d="M8.5 21.5 13 16l3.2 3.6L19 16.5l4.5 5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity=".95" />
      <circle cx="20.5" cy="10.8" r="2.1" fill="#fff" />
      <path d="M6.5 25.5 25.5 6.5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".35" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2", className)}>
      <LogoMark />
      <span className="text-[15px] font-semibold tracking-tight text-fg">AI Data Cleaner</span>
    </span>
  );
}
