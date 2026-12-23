/**
 * Installing AhiBizz from the browser. Chrome, Edge and Samsung Internet offer the install
 * dialog through `beforeinstallprompt`, which can fire before React starts; this script runs
 * first in <head> and keeps the offer on `window` until AppPwa takes it. Safari, iOS and
 * Firefox have no such offer, so their visitors get one line showing the exact tap instead.
 */
export const installCaptureBootstrap =
  '(function(){var w=window;w.addEventListener("beforeinstallprompt",function(e){e.preventDefault();w.__ahibizzInstall=e;w.dispatchEvent(new Event("ahibizz-installable"))});w.addEventListener("appinstalled",function(){w.__ahibizzInstall=null;w.__ahibizzInstalled=true;w.dispatchEvent(new Event("ahibizz-installed"))})})();';

/** How this browser installs an app when it does not offer the install dialog itself. */
export type InstallWay =
  /** iPhone and iPad, in any browser: Share, then Add to Home Screen. */
  | "ios"
  /** Android browsers: their own menu, then Install app. */
  | "android"
  /** Safari on a Mac: Share (or File), then Add to Dock. */
  | "mac-safari"
  /** Facebook, Instagram and other in-app viewers cannot install; open the real browser. */
  | "in-app"
  /** Firefox on a computer has no installation of web apps. */
  | "firefox"
  /** Chrome or Edge on a computer: the install mark in the address bar. */
  | "desktop";

export function installWay(agent: string, touchPoints = 0): InstallWay {
  if (/FBAN|FBAV|Instagram|\bLine\/|; wv\)/i.test(agent)) return "in-app";
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return "ios";
  if (/Android/.test(agent)) return "android";
  if (/Firefox\//.test(agent)) return "firefox";
  if (
    /Macintosh/.test(agent) &&
    /Version\/[\d.]+.*Safari\//.test(agent) &&
    !/Chrome|Edg\//.test(agent)
  )
    return "mac-safari";
  return "desktop";
}

/** Where the browser remembers when "Instaliraj AhiBizz" last came up by itself. */
export const installOfferKey = "ahibizz.install-offer.v1";
/** After it came up once, the offer stays away this long, whatever the visitor did with it. */
export const installOfferPauseMs = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether "Instaliraj AhiBizz" comes up by itself on entering (the owner, 2026-12-06): in a
 * browser tab only, never in the installed app or the Play edition, nor in the preview of an
 * editor, not where nothing can be installed (Firefox on a computer), not on the install page
 * itself, and at most once in `installOfferPauseMs`. An unreadable or future time counts as
 * never offered.
 */
export function offersInstall(input: {
  installed: boolean;
  playEdition: boolean;
  framed: boolean;
  way: InstallWay;
  pathname: string;
  lastOffered: string | null;
  now: number;
}): boolean {
  if (input.installed || input.playEdition || input.framed || input.way === "firefox") return false;
  // Never over the install page itself, nor over the intro (/uvod), a screen of its own.
  if (input.pathname === "/instaliraj" || input.pathname === "/uvod") return false;
  const last = Number(input.lastOffered);
  if (input.lastOffered === null || !Number.isFinite(last) || last > input.now) return true;
  return input.now - last >= installOfferPauseMs;
}
