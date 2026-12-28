import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    { path: "", priority: 1 },
    { path: "/video", priority: 0.9 },
    { path: "/how-it-works", priority: 0.8 },
    { path: "/features", priority: 0.8 },
    { path: "/faq", priority: 0.7 },
    { path: "/privacy", priority: 0.6 },
    { path: "/about", priority: 0.5 },
  ];
  return pages.map((p) => ({ url: `${SITE.url}${p.path}`, changeFrequency: "monthly", priority: p.priority }));
}
