import { describe, expect, it } from "vitest";
import { resolveSiteUrl } from "@/lib/site";

describe("site URL", () => {
  it("prefers the explicit domain, then Vercel's, and never guesses", () => {
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "https://example.com/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://example.com");
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "example.com" })).toBe("https://example.com");
    expect(resolveSiteUrl({ NEXT_PUBLIC_SITE_URL: "", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://x.vercel.app");
    expect(resolveSiteUrl({})).toBe("http://localhost:3000");
  });
});
