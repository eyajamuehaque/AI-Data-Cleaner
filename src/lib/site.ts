import type { Metadata } from "next";

/**
 * Public address of the site, used for canonical URLs, the sitemap and social
 * previews. Evaluated at build time, on the server only.
 *  1. NEXT_PUBLIC_SITE_URL: set this to force a specific domain.
 *  2. VERCEL_PROJECT_PRODUCTION_URL: provided by Vercel (custom domain if any).
 *  3. localhost: never fall back to a guessed domain, because a canonical URL
 *     on a site we do not own tells Google not to index ours.
 */
export function resolveSiteUrl(env: Record<string, string | undefined>): string {
  const raw = env.NEXT_PUBLIC_SITE_URL?.trim() || env.VERCEL_PROJECT_PRODUCTION_URL?.trim() || "http://localhost:3000";
  return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
}

export const SITE = {
  name: "AI Data Cleaner",
  url: resolveSiteUrl(process.env),
  title: "Free Image Metadata Remover: Strip EXIF & GPS | AI Data Cleaner",
  description:
    "Remove EXIF, GPS location and AI metadata from photos for free. Works in your browser with JPG, PNG, WebP and HEIC. Images are never uploaded.",
};

const SHARE_IMAGE = { url: "/og-image.png", width: 1200, height: 630, alt: "AI Data Cleaner: remove hidden data from your photos" };

/** Title, description, canonical URL and matching social tags for one page. */
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: SITE.name, locale: "en_US", title, description, url: path, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [SHARE_IMAGE] },
  };
}
