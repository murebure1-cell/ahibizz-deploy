import { headers } from "next/headers";
import { type AdminToolBack, adminSectionPath, businessesBack } from "../lib/admin-navigation";
import { menuPath } from "../lib/app-menu";
import { openingVisitor } from "./opening-gate";

/**
 * The way back from a place that a signed-in person reaches from "Moj profil" (its lower groups
 * hold the menu's rows, AccountOverview) or from the menu, and a guest from the menu. A member
 * who came from the menu goes back to it (same-origin navigations carry the page they left as
 * the referrer). Labels are Bosnian source texts for `t()`.
 */
export async function placeBack(): Promise<{ href: string; label: "Moj profil" | "Meni" }> {
  if ((await openingVisitor()) === "guest") return { href: menuPath, label: "Meni" };
  return cameFromMenu((await headers()).get("referer"))
    ? { href: menuPath, label: "Meni" }
    : { href: "/nalog", label: "Moj profil" };
}

/** Whether the referrer is this site's menu. */
export function cameFromMenu(referer: string | null): boolean {
  if (!referer) return false;
  try {
    return new URL(referer).pathname === menuPath;
  } catch {
    return false;
  }
}

/**
 * The page the visitor came from when it is one of `places` (paths; a place also covers the pages
 * under it), as path and query, so a screen opened from several lists goes back to the one it
 * came from. Only the path is taken, never the referrer's origin.
 */
export async function cameFromPlace(places: readonly string[]): Promise<string | null> {
  const referer = (await headers()).get("referer");
  if (!referer) return null;
  try {
    const { pathname, search } = new URL(referer);
    return places.some((place) => pathname === place || pathname.startsWith(`${place}/`))
      ? pathname + search
      : null;
  } catch {
    return null;
  }
}

/** The way back of an administration tool linked from both Djelatnosti and Alati. */
export async function adminToolBack(): Promise<AdminToolBack> {
  const tools = adminSectionPath("system");
  return (await cameFromPlace(["/administracija"])) === tools
    ? { href: tools, label: "Alati" }
    : businessesBack;
}
