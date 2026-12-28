/* AI Data Cleaner service worker — offline support for the application shell.
 *
 * Privacy: only same-origin GET requests for the app's own pages and static
 * assets are cached. User images are never fetched over the network (they
 * stay in memory as blob: URLs), so they can never end up in this cache.
 */
const VERSION = "ai-data-cleaner-v1";
const PAGES = ["/", "/video", "/how-it-works", "/features", "/privacy", "/faq", "/about"];
const STATIC = ["/manifest.webmanifest", "/icon.svg", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => Promise.all([...PAGES, ...STATIC].map((url) => cache.add(url).catch(() => undefined)))),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

// The page sends the list of assets it already loaded before the SW took control.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_ASSETS" || !Array.isArray(data.assets)) return;
  event.waitUntil(
    caches.open(VERSION).then((cache) =>
      Promise.all(
        data.assets
          .filter((u) => typeof u === "string" && new URL(u).origin === self.location.origin)
          .slice(0, 300)
          .map((u) => cache.match(u).then((hit) => hit || cache.add(u).catch(() => undefined))),
      ),
    ),
  );
});

function isStaticAsset(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || /\.(woff2?|svg|png|ico|webmanifest)$/.test(url.pathname);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // React Server Component payloads change per navigation; let them hit the network.
  if (url.searchParams.has("_rsc") || req.headers.get("RSC") === "1") return;

  if (isStaticAsset(url)) {
    // Hashed, immutable assets: cache first.
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok && res.type === "basic") {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  if (req.mode === "navigate") {
    // Pages: network first so updates arrive, cache as offline fallback.
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(async () => (await caches.match(url.pathname)) || (await caches.match("/")) || Response.error()),
    );
  }
});
