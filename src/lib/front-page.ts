/**
 * What stands at "/". By the owner's decision of 2026-11-29 a visitor without a session sees the
 * landing page there, and everyone else the directory home: a signed-in visitor, the installed
 * app (its manifest starts at "/?source=pwa") and the Play edition. The directory home is also
 * at "/pocetna" for everyone, which is where the app's own "Početna" leads.
 */
export type FrontPage = "landing" | "home";

/** The directory home's own address. */
export const homePath = "/pocetna";

/**
 * The directory home narrowed to a place, or as it is when none is given. The home's own place
 * picker uses this, never "/": there a guest would get the landing page, which reads no place.
 */
export function homePlacePath(place?: string): string {
  return place ? `${homePath}?${new URLSearchParams({ mjesto: place })}` : homePath;
}

/** Whether the request came from the installed app's start address. */
export function fromInstalledApp(source: unknown): boolean {
  return source === "pwa" || (Array.isArray(source) && source.includes("pwa"));
}

export function frontPage(visitor: {
  playEdition: boolean;
  installedApp: boolean;
  signedIn: boolean;
}): FrontPage {
  return visitor.playEdition || visitor.installedApp || visitor.signedIn ? "home" : "landing";
}
