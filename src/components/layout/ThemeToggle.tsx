"use client";

import { Moon, Sun } from "lucide-react";

/**
 * Toggles data-theme on <html>. The initial theme is applied by an inline
 * script in the root layout before first paint, so no state is needed here:
 * both icons are rendered and CSS shows the right one.
 */
export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try {
      localStorage.setItem("ai-data-cleaner-theme", next);
    } catch {
      /* storage unavailable — theme still switches for this page */
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "dark" ? "#0b0b0d" : "#fafafa");
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle dark mode"
      className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg"
    >
      <Sun className="hidden h-[18px] w-[18px] dark:block" aria-hidden />
      <Moon className="h-[18px] w-[18px] dark:hidden" aria-hidden />
    </button>
  );
}

export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("ai-data-cleaner-theme");if(t!=="light"&&t!=="dark"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
