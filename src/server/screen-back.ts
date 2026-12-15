import { headers } from "next/headers";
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
