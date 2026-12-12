import { headers } from "next/headers";
import { getAppNewsStore } from "../../server/app-news";
import { getLocale } from "../../server/i18n";
import { AppNewsSheet } from "./AppNewsSheet";

/**
 * The place of "Novosti u aplikaciji" on a page (the owner's "ok radi" of 2026-12-12): for a
 * signed-in person the newest published announcement she has not seen, as a sheet; for a guest,
 * and when there is nothing new, nothing at all. It stands only on the app's home and on the
 * account's first screen, the two places a person lands on when she opens the app, so it never
 * comes up over signing in, registering, paying or sending a request.
 */
export async function AppNewsSlot() {
  try {
    const requestHeaders = await headers();
    // A guest carries no session: nothing is asked of the database.
    if (!requestHeaders.get("cookie")) return null;
    const shown = await getAppNewsStore()?.current(requestHeaders, await getLocale());
    if (!shown) return null;
    return <AppNewsSheet key={shown.news.id} actor={shown.accountId} news={shown.news} />;
  } catch {
    // Not signed in, not let in, or the database away: the page stands without it.
    return null;
  }
}
