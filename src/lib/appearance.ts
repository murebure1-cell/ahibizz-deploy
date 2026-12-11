export type Appearance = "system" | "light" | "dark";
export type ResolvedAppearance = "light" | "dark";

export const appearanceStorageKey = "ahibizz.appearance.v1";

/**
 * Without a stored choice everyone sees the light theme, like the fifth version's prototype
 * (owner, 2026-12-11), until he decides otherwise; dark stays in the settings. A stored choice
 * still wins.
 */
export const defaultAppearance: Appearance = "light";

export function isAppearance(value: unknown): value is Appearance {
  return value === "system" || value === "light" || value === "dark";
}

export function resolveAppearance(value: Appearance, systemDark: boolean): ResolvedAppearance {
  return value === "system" ? (systemDark ? "dark" : "light") : value;
}

/** The other theme: the header switch always picks an explicit light or dark. */
export function toggledAppearance(theme: ResolvedAppearance): ResolvedAppearance {
  return theme === "dark" ? "light" : "dark";
}

/**
 * The browser's bar (theme-color) in each theme: the screen's colour, --ui-screen in globals.css
 * (white in the light theme, graphite in the dark). The manifest's colours are the light one, the
 * default.
 */
export const themeColors: Readonly<Record<ResolvedAppearance, string>> = {
  light: "#ffffff",
  dark: "#0b0d10",
};

/** The full-screen viewers (reels, stories) are dark in either theme. */
const darkViewer = /^\/(?:reels|story)\//;

/**
 * Pages drawn on the dark palette whatever the stored choice: "Uskoro otvaramo" is a presentation
 * page drawn dark (decided before the fifth version, which kept it). The stored choice stays as it
 * is and returns on the next page.
 */
const darkPage = /^\/uskoro(?:\/|$)/;

/** The theme a page is drawn in: the chosen one, or dark on the pages that are always dark. */
export function pageTheme(theme: ResolvedAppearance, pathname: string): ResolvedAppearance {
  return darkPage.test(pathname) ? "dark" : theme;
}

/** The colour of the browser's bar on a page in a theme. */
export function themeColorFor(theme: ResolvedAppearance, pathname: string): string {
  return darkViewer.test(pathname) ? themeColors.dark : themeColors[pageTheme(theme, pathname)];
}

/** Sets every theme-color tag of the page; the server draws the light default. */
export function applyThemeColor(theme: ResolvedAppearance, pathname: string): void {
  const color = themeColorFor(theme, pathname);
  for (const tag of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
    if (tag.content !== color) tag.content = color;
}

/**
 * A display cache only. Signed account settings remain the source of truth. Before paint it puts
 * the stored theme, or the light default, on <html> (dark on the always-dark pages, see pageTheme)
 * and the matching colour in the browser's bar, the same as applyThemeColor; AppAppearance keeps
 * both in step afterwards.
 */
export const appearanceBootstrap = `(()=>{try{let v;try{v=localStorage.getItem("${appearanceStorageKey}")}catch{}const a=v==="light"||v==="dark"||v==="system"?v:"${defaultAppearance}";let p="";try{p=location.pathname}catch{}const t=${darkPage}.test(p)?"dark":a==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):a;document.documentElement.dataset.appearance=a;document.documentElement.dataset.theme=t;try{const c=${darkViewer}.test(location.pathname)?"${themeColors.dark}":t==="light"?"${themeColors.light}":"${themeColors.dark}";for(const m of document.querySelectorAll('meta[name="theme-color"]'))m.content=c}catch{}}catch{}})();`;
