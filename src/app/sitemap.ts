import type { MetadataRoute } from "next";
import { IS_PLAY_EDITION } from "../lib/distribution";
import { indexablePaths } from "../lib/seo";
import { siteOrigin } from "../server/site-origin";

export const dynamic = "force-dynamic";

/**
 * Exactly the pages search engines may index (lib/seo.ts, the owner's decision of 2026-12-03):
 * every one of them is open while the app is closed too. Businesses and articles are left out
 * until the owner decides on indexing them at the opening.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  if (!origin) return [];
  return indexablePaths(IS_PLAY_EDITION).map((path) => ({
    url: `${origin}${path === "/" ? "" : path}`,
    changeFrequency: path === "/" ? "daily" : "weekly",
    priority: path === "/" ? 1 : 0.6,
  }));
}
