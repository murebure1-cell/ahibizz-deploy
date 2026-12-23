import type { AnalyticsSource } from "./account-analytics";

/** The source of a visit from the page it was opened on; `sponsored` when a paid place led here. */
export function visitSourceOf(from: string, origin: string, sponsored = false): AnalyticsSource {
  if (sponsored) return "sponsored";
  try {
    const page = new URL(from);
    if (page.origin !== origin) return "other";
    if (page.pathname.startsWith("/mapa")) return "map";
    if (page.pathname.startsWith("/reels")) return "reels";
    if (page.pathname.startsWith("/kategorije")) return "category";
    if (page.pathname.startsWith("/pretraga"))
      return page.searchParams.has("categoryId") || page.searchParams.has("subcategoryId")
        ? "category"
        : "search";
  } catch {
    // No referrer or an unreadable one: counted as other.
  }
  return "other";
}
