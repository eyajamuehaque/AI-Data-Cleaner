"use client";

import { useEffect } from "react";

/**
 * Registers the offline service worker in production, loads the processing
 * code in the background, and hands the worker the list
 * of already-loaded application assets so they can be cached for offline use.
 * Only the app's own static files are cached — never user images.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        await navigator.serviceWorker.ready;
        const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        if (!saveData) {
          await new Promise<void>((r) => ("requestIdleCallback" in window ? requestIdleCallback(() => r(), { timeout: 3000 }) : setTimeout(r, 1000)));
          await (await import("@/lib/processing/warmup")).warmUp();
          document.documentElement.dataset.offlineReady = "true";
        }
        const assets = performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((u) => u.startsWith(location.origin) && /\/_next\/static\/|\.(woff2?|svg|png|webmanifest)$/.test(u));
        (reg.active ?? navigator.serviceWorker.controller)?.postMessage({ type: "CACHE_ASSETS", assets });
      } catch {
        /* Offline support is optional; the app works without it. */
      }
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);
  return null;
}
