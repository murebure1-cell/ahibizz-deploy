/**
 * The page this tab showed before the current one, so a "‹ Nazad" link can step back in the
 * history instead of pushing its target again (which made the phone's back gesture return to the
 * screen just left). NavigationProgress records every arrival; on a full load the same-origin
 * referrer stands in.
 */
let previous: string | null = null;
let current: string | null = null;

/** Records an arrival at `url` (path and query). */
export function notePage(url: string) {
  if (url === current) return;
  if (current === null && typeof document !== "undefined" && document.referrer) {
    try {
      const from = new URL(document.referrer);
      if (from.origin === window.location.origin) current = from.pathname + from.search;
    } catch {}
  }
  previous = current;
  current = url;
}

/** Whether `href` is the page shown just before this one, so history.back() lands on it. */
export function previousIs(href: string, prev: string | null = previous): boolean {
  if (!prev) return false;
  const target = new URL(href, "http://x");
  const from = new URL(prev, "http://x");
  // The query is part of the place: /nalog and /nalog?odjeljak=postavke are different screens.
  return target.pathname === from.pathname && target.search === from.search;
}
