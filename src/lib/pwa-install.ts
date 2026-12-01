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
