import { prefersReducedMotion } from "./motion";

/**
 * Card to business page (AnimKartica): the card's photo grows into the profile's cover through
 * the View Transitions API, the list fades and the profile's parts rise after it. Where the API
 * is missing, or for people who ask for less motion, the link navigates as before and the page
 * arrives with the ordinary page entry.
 */

/** The name the card's photo and the profile's cover share for the length of one transition. */
export const sharedCoverName = "business-cover";

/** Marks the document while the shared transition runs; motion.css scopes its rules to it. */
export const sharedTransitionFlag = "card";

/**
 * How long the old page may stay frozen while the business page loads. The browser draws nothing
 * and takes no input meanwhile, so the wait stays short: after it the frozen picture is released,
 * the navigation bar shows the load, and the page arrives on its own with the ordinary page entry.
 * The card prefetches its page on hover and focus so that it usually comes in time.
 */
export const sharedWaitMs = 300;
/**
 * The same freeze for an ordinary link, which prefetches nothing: kept under what a tap feels as
 * a stall; a slower page arrives by itself under the navigation bar.
 */
export const pageWaitMs = 100;

/**
 * Set on the business page's main element once its cover took over the card's photo. It keeps
 * the ordinary page entry off for that element after html[data-vt] is cleared, so the page that
 * has just landed does not fade in a second time (motion.css).
 */
export const sharedArrivedAttribute = "data-vt-arrived";

/** The rise of the last profile part ends this long after the tap (--shared-actions + --motion-rise). */
export const sharedSettleMs = 570;

type Click = {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
};

/** Only a plain primary click is taken over; a new tab, a download or a modified click is left alone. */
export function isPlainClick(event: Click, target?: string | null): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey &&
    !event.defaultPrevented &&
    (!target || target === "_self")
  );
}

type TransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void> | void) => { finished: Promise<void> };
};

/** True in a browser with View Transitions: an ordinary page change crossfades even under reduced motion. */
function canFadePage(): boolean {
  if (typeof document === "undefined") return false;
  return typeof (document as TransitionDocument).startViewTransition === "function";
}

/** True in a browser with View Transitions, when motion is welcome. */
export function canShareTransition(): boolean {
  return canFadePage() && !prefersReducedMotion();
}

/** Resolves true once `ready()` holds, checking after every change to the page, or false at the deadline. */
export function waitForElement(ready: () => boolean, timeout: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (ready()) {
      resolve(true);
      return;
    }
    const observer = new MutationObserver(() => {
      if (!ready()) return;
      done(true);
    });
    const timer = window.setTimeout(() => done(false), timeout);
    function done(found: boolean) {
      observer.disconnect();
      window.clearTimeout(timer);
      resolve(found);
    }
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

/**
 * Opens a business page with the card's photo growing into the cover. `navigate` is the
 * router's push; it is called inside the transition, after the old page has been captured.
 */
export function openWithSharedCover({
  businessId,
  href,
  source,
  navigate,
}: {
  businessId: string;
  href: string;
  source: HTMLElement;
  navigate: (href: string) => void;
}) {
  const root = document.documentElement;
  const doc = document as TransitionDocument;
  const coverSelector = `[data-vt-cover="${CSS.escape(businessId)}"]`;
  let cover: HTMLElement | null = null;
  source.style.viewTransitionName = sharedCoverName;
  let transition: { finished: Promise<void> };
  try {
    transition = (
      doc.startViewTransition as NonNullable<TransitionDocument["startViewTransition"]>
    ).call(doc, async () => {
      // The old page is captured: hand the name over to the cover of the page that comes.
      source.style.viewTransitionName = "";
      root.dataset.vt = sharedTransitionFlag;
      navigate(href);
      const arrived = await waitForElement(() => {
        cover = document.querySelector<HTMLElement>(coverSelector);
        return cover !== null;
      }, sharedWaitMs);
      if (arrived && cover) {
        (cover as HTMLElement).style.viewTransitionName = sharedCoverName;
        (cover as HTMLElement).closest("#glavni-sadrzaj")?.setAttribute(sharedArrivedAttribute, "");
      }
      // A slow page arrives by itself later, with the ordinary page entry.
      else delete root.dataset.vt;
    });
  } catch {
    source.style.viewTransitionName = "";
    delete root.dataset.vt;
    navigate(href);
    return;
  }
  transition.finished
    .catch(() => undefined)
    .finally(() => {
      if (cover) (cover as HTMLElement).style.viewTransitionName = "";
      // The profile's parts are still rising on the live page; let them land first.
      window.setTimeout(() => {
        if (root.dataset.vt !== sharedTransitionFlag) return;
        // A page that arrived meanwhile (a quick step back) is on screen already: clearing the
        // flag must not start its entry now.
        document.getElementById("glavni-sadrzaj")?.setAttribute("data-vt-arrived", "");
        delete root.dataset.vt;
      }, sharedSettleMs);
    });
}

/** Marks the document while the cover shrinks back into its card (motion.css, card-back rules). */
export const cardBackFlag = "card-back";

/** Marks the document while an ordinary page change runs (motion.css, html[data-vt="page"]). */
export const pageFlag = "page";

/**
 * A link, or anything around it, with this attribute runs its own motion and is left alone by
 * the page change: a directory card, the profile's way back, the map card's "Uputstva".
 */
export const ownMotionAttribute = "data-vt-own";

/** The selector of a business's card photo on a list (DirectoryResultCard). */
export function cardSourceSelector(businessId: string): string {
  return `[data-vt-source="${CSS.escape(businessId)}"]`;
}

type Box = { top: number; bottom: number; left: number; right: number };

/** True when some of the box is inside the window; a picture far off screen is not worth moving. */
export function isInView(box: Box, width: number, height: number): boolean {
  return box.bottom > 0 && box.top < height && box.right > 0 && box.left < width;
}

function inView(element: Element): boolean {
  return isInView(element.getBoundingClientRect(), window.innerWidth, window.innerHeight);
}

/**
 * Whether a click on a link changes the page in the app with the ordinary fade: a link to
 * another page of this site, opened in place. A new tab, a download, a jump within the page, a
 * change of filters on the same page and the app's own API are left alone.
 */
export function isPageChange(
  link: { href: string; target?: string | null; download?: boolean; ownMotion?: boolean },
  current: { origin: string; pathname: string },
): boolean {
  if (link.ownMotion || link.download) return false;
  if (link.target && link.target !== "_self") return false;
  let url: URL;
  try {
    url = new URL(link.href, `${current.origin}${current.pathname}`);
  } catch {
    return false;
  }
  if (url.origin !== current.origin) return false;
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  if (url.pathname === current.pathname) return false;
  return url.pathname !== "/api" && !url.pathname.startsWith("/api/");
}

/**
 * Back from a business page to its card (AnimKartica, reversed): the cover shrinks into the
 * card's photo while the profile fades and the list fades in under it. `update` changes the page
 * (the router's push, or the browser's own step back); it runs inside the transition, after the
 * profile has been captured. Returns false when nothing was started and `update` has not run.
 */
export function returnToCard({
  businessId,
  cover,
  update,
}: {
  businessId: string;
  cover: HTMLElement;
  update: () => void;
}): boolean {
  if (!canShareTransition() || !inView(cover)) return false;
  const root = document.documentElement;
  const doc = document as TransitionDocument;
  const leaving = cover.closest("#glavni-sadrzaj");
  // The cover's buttons do not shrink with it: they fade with the profile.
  const bar = cover.querySelector<HTMLElement>('[data-vt-part="cover-bar"]');
  let card: HTMLElement | null = null;
  root.dataset.vt = cardBackFlag;
  cover.style.viewTransitionName = sharedCoverName;
  if (bar) bar.style.viewTransitionName = "business-cover-bar";
  const release = () => {
    cover.style.viewTransitionName = "";
    if (bar) bar.style.viewTransitionName = "";
  };
  let transition: { finished: Promise<void> };
  try {
    transition = (
      doc.startViewTransition as NonNullable<TransitionDocument["startViewTransition"]>
    ).call(doc, async () => {
      release();
      update();
      // The page that comes is there once it has its own main element; the card may not be on it.
      let page: Element | null = null;
      const arrived = await waitForElement(() => {
        const found = document.querySelector<HTMLElement>(cardSourceSelector(businessId));
        card = found && !leaving?.contains(found) ? found : null;
        page =
          [...document.querySelectorAll("#glavni-sadrzaj")].find((main) => main !== leaving) ??
          null;
        return card !== null || page !== null;
      }, sharedWaitMs);
      if (!arrived) {
        // A slow page arrives by itself later, with the ordinary page entry.
        delete root.dataset.vt;
        return;
      }
      const target = card as HTMLElement | null;
      if (target && inView(target)) target.style.viewTransitionName = sharedCoverName;
      // Clearing html[data-vt] afterwards must not start the page's entry again.
      (target?.closest("#glavni-sadrzaj") ?? (page as Element | null))?.setAttribute(
        sharedArrivedAttribute,
        "",
      );
    });
  } catch {
    release();
    delete root.dataset.vt;
    update();
    return true;
  }
  transition.finished
    .catch(() => undefined)
    .finally(() => {
      if (card) (card as HTMLElement).style.viewTransitionName = "";
      if (root.dataset.vt === cardBackFlag) delete root.dataset.vt;
    });
  return true;
}

/**
 * Runs `update` inside an ordinary page change (AnimRacunar): the old page fades out on top in
 * --motion-fast while the new one rises beneath it with its usual entry. `arrived` says when the
 * new page is there; after sharedWaitMs the frozen picture is let go either way.
 */
function fadePage(update: () => boolean, arrived: () => boolean) {
  const root = document.documentElement;
  const doc = document as TransitionDocument;
  root.dataset.vt = pageFlag;
  let transition: { finished: Promise<void> };
  try {
    transition = (
      doc.startViewTransition as NonNullable<TransitionDocument["startViewTransition"]>
    ).call(doc, async () => {
      // A link nobody took over is followed by the browser: the whole document goes anyway.
      if (!update()) return;
      await waitForElement(arrived, pageWaitMs);
    });
  } catch {
    delete root.dataset.vt;
    update();
    return;
  }
  transition.finished
    .catch(() => undefined)
    .finally(() => {
      if (root.dataset.vt === pageFlag) delete root.dataset.vt;
    });
}

type PopState = PopStateEvent & { hasUAVisualTransition?: boolean };

/**
 * Starts the page changes for the whole app (mounted once, by PageTransitions) and returns the
 * way to stop them:
 * - a plain click on a link to another page of the app fades the old page out (AnimRacunar);
 * - stepping back from a business page to the list it came from shrinks the cover into its card
 *   (AnimKartica). A browser that already draws its own step back (a swipe) is left alone.
 * The click is held back in the capture phase and given again inside the transition, so Next's
 * Link still does the navigation with all of its own options (replace, scroll, prefetch).
 */
export function installPageTransitions(): () => void {
  let replaying = false;

  function onClick(event: MouseEvent) {
    if (replaying || !isPlainClick(event)) return;
    const link = (event.target as Element | null)?.closest?.("a[href]");
    if (!(link instanceof HTMLAnchorElement)) return;
    if (document.documentElement.dataset.vt || !canFadePage()) return;
    const page = {
      href: link.href,
      target: link.getAttribute("target"),
      download: link.hasAttribute("download"),
      ownMotion: link.closest(`[${ownMotionAttribute}]`) !== null,
    };
    if (!isPageChange(page, window.location)) return;
    // A redirect (a guarded page, /uskoro) ends elsewhere: any new address counts as arrived.
    const from = window.location.pathname + window.location.search;
    event.preventDefault();
    event.stopPropagation();
    fadePage(
      () => {
        const again = new MouseEvent("click", { bubbles: true, cancelable: true, view: window });
        replaying = true;
        try {
          link.dispatchEvent(again);
        } finally {
          replaying = false;
        }
        // Next's Link cancels the click it navigates with; an ordinary link leaves the document.
        return again.defaultPrevented;
      },
      () => window.location.pathname + window.location.search !== from,
    );
  }

  function onPopState(event: PopState) {
    if (replaying || event.hasUAVisualTransition) return;
    if (document.documentElement.dataset.vt) return;
    const cover = document.querySelector<HTMLElement>("[data-vt-cover]");
    const businessId = cover?.dataset.vtCover;
    if (!cover || !businessId) return;
    // A step that stays on the profile (closing its gallery) is not a step back to the list.
    if (event.state?.ahiGallery || window.location.pathname === cover.dataset.vtPath) return;
    const state = event.state;
    // The router hears the step back only once the profile has been captured.
    const started = returnToCard({
      businessId,
      cover,
      update: () => {
        replaying = true;
        try {
          window.dispatchEvent(new PopStateEvent("popstate", { state }));
        } finally {
          replaying = false;
        }
      },
    });
    if (started) event.stopImmediatePropagation();
  }

  document.addEventListener("click", onClick, true);
  // Capture on the window runs before the router's own listener.
  window.addEventListener("popstate", onPopState, true);
  return () => {
    document.removeEventListener("click", onClick, true);
    window.removeEventListener("popstate", onPopState, true);
  };
}
