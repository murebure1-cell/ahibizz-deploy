import { logoIntroStorageKey } from "./logo-intro";

/** Set for the browser tab once the home page has opened in it; the short logo plays once a tab. */
export const logoColdOpenSessionKey = "ahibizz.cold-open.v1";

/**
 * How long the short logo covers the home page, in milliseconds: about a second of logo
 * (--motion-cold-logo), a short hold and the 200 ms fade (logo-cold-open.module.css).
 */
export const logoColdOpenDuration = 1400;

/**
 * Runs before the home page is painted and marks the document when the short opening logo
 * (LogoAnimOtvaranje) should play: only on a cold open of a tab, only on a device that has
 * already seen the long first-visit intro (LogoIntro), and never for people who ask for less
 * motion. Unreadable storage keeps it off, as with the intro. Its own timer removes the mark, so
 * the page is never left waiting if the app's script does not start.
 */
export const logoColdOpenBootstrap = `(()=>{try{if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;if(localStorage.getItem("${logoIntroStorageKey}")!==null&&sessionStorage.getItem("${logoColdOpenSessionKey}")===null){const d=document.documentElement.dataset;d.cold="play";setTimeout(()=>{delete d.cold},${logoColdOpenDuration + 700})}}catch{}})();`;
