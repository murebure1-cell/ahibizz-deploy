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
 * The same freeze before a slide: the new screen must be drawn before its picture is taken, and a
 * row prefetches nothing, so a first visit (its code still loading) needs longer than a card.
 */
export const slideWaitMs = 500;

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
    // A pane shown again (hidden taken off) is a change of screen too.
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden"],
    });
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
  link: {
    href: string;
    target?: string | null;
    download?: boolean;
    ownMotion?: boolean;
    /** A row or a way back (data-vt-step): another query is another screen (/nalog?odjeljak=…). */
    screen?: boolean;
  },
  current: { origin: string; pathname: string; search?: string },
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
  if (url.pathname === current.pathname && (!link.screen || url.search === (current.search ?? "")))
    return false;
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

/** Marks the document while a screen slides in from the trailing edge (motion.css, klizanje). */
export const pushFlag = "push";
/** Marks the document while a screen slides back out to the trailing edge. */
export const backFlag = "back";

/** On a link, says which way it leads: "in" a row to a deeper screen, "back" the screen's way back. */
export const stepAttribute = "data-vt-step";

/**
 * Which motion a link's page change gets (klizanje, the owner's item 37): its way back slides
 * back, a tab of the dock or the top menu and a jump to a tab's page crossfade, any other link
 * of the app goes one screen deeper. Less motion only crossfades.
 */
export function pageStep(link: {
  step?: string | null;
  tab: boolean;
  reduced: boolean;
}): typeof pushFlag | typeof backFlag | typeof pageFlag {
  if (link.reduced) return pageFlag;
  if (link.step === "back") return backFlag;
  if (link.tab) return pageFlag;
  return pushFlag;
}

/** True for a link in the dock or the top menu, or to the place one of the dock's tabs opens. */
function isTabJump(link: HTMLAnchorElement): boolean {
  if (link.closest("[data-mobile-dock], .site-header")) return true;
  const place = (a: HTMLAnchorElement) => a.pathname + a.search;
  return [...document.querySelectorAll<HTMLAnchorElement>("[data-mobile-dock] a[href]")].some(
    (tab) => place(tab) === place(link),
  );
}

/**
 * Runs `update` inside a slide (klizanje): `flag` is push or back. The new screen must be on the
 * page before the picture is taken (slideWaitMs); a slower page is let go with the ordinary fade
 * and arrives with its own entry under the navigation bar.
 */
function slidePage(flag: string, update: () => boolean, arrived: () => boolean) {
  const root = document.documentElement;
  const doc = document as TransitionDocument;
  root.dataset.vt = flag;
  let transition: { finished: Promise<void> };
  try {
    transition = (
      doc.startViewTransition as NonNullable<TransitionDocument["startViewTransition"]>
    ).call(doc, async () => {
      if (!update()) return;
      if (await waitForElement(arrived, slideWaitMs))
        // Clearing html[data-vt] afterwards must not start the page's entry again; "slide" tells
        // the step back that this screen came in sliding, not from a card.
        document.getElementById("glavni-sadrzaj")?.setAttribute(sharedArrivedAttribute, "slide");
      else root.dataset.vt = pageFlag;
    });
  } catch {
    delete root.dataset.vt;
    update();
    return;
  }
  transition.finished
    .catch(() => undefined)
    .finally(() => {
      if (root.dataset.vt === flag || root.dataset.vt === pageFlag) delete root.dataset.vt;
    });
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

/**
 * Says, once called, whether another screen has been drawn: a new main element, or other
 * visible text in it (innerText leaves hidden panes out, as /nalog keeps its sections mounted).
 */
function screenChanged(): () => boolean {
  const leaving = document.getElementById("glavni-sadrzaj");
  const before = leaving?.innerText;
  return () => {
    const main = document.getElementById("glavni-sadrzaj");
    return main !== null && (main !== leaving || main.innerText !== before);
  };
}

/** Slides a change of screen that is no link (a row that shows another pane of /nalog). */
export function stepScreen(flag: typeof pushFlag | typeof backFlag, update: () => void) {
  if (document.documentElement.dataset.vt || !canFadePage()) {
    update();
    return;
  }
  (prefersReducedMotion() ? fadePage : slidePage.bind(null, flag))(() => {
    update();
    return true;
  }, screenChanged());
}

type PopState = PopStateEvent & { hasUAVisualTransition?: boolean };
type NavigateLike = {
  navigationType: string;
  destination: { url: string; index: number };
};
type NavigationLike = {
  currentEntry: { index: number } | null;
  addEventListener(type: "navigate", listener: (event: NavigateLike) => void): void;
  removeEventListener(type: "navigate", listener: (event: NavigateLike) => void): void;
};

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
    const step = link.getAttribute(stepAttribute);
    const page = {
      href: link.href,
      target: link.getAttribute("target"),
      download: link.hasAttribute("download"),
      ownMotion: link.closest(`[${ownMotionAttribute}]`) !== null,
      screen: step !== null,
    };
    if (!isPageChange(page, window.location)) return;
    const flag = pageStep({ step, tab: isTabJump(link), reduced: prefersReducedMotion() });
    // A redirect (a guarded page, /uskoro) ends elsewhere: any new address counts as arrived.
    const from = window.location.pathname + window.location.search;
    const drawn = screenChanged();
    event.preventDefault();
    event.stopPropagation();
    (flag === pageFlag ? fadePage : slidePage.bind(null, flag))(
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
      // A step back through the history changes the address before the screen is drawn.
      () => window.location.pathname + window.location.search !== from && drawn(),
    );
  }

  // The Navigation API says which way a step through the history goes, before popstate comes.
  let traverse: typeof pushFlag | typeof backFlag | null = null;
  const nav = (window as Window & { navigation?: NavigationLike }).navigation;
  function onNavigate(event: NavigateLike) {
    traverse = null;
    if (event.navigationType !== "traverse" || !nav?.currentEntry) return;
    const to = new URL(event.destination.url);
    // A step within the same screen (a gallery closing, a jump) is not a change of screen.
    if (to.pathname === window.location.pathname && to.search === window.location.search) return;
    traverse = event.destination.index < nav.currentEntry.index ? backFlag : pushFlag;
  }

  function onPopState(event: PopState) {
    const step = traverse;
    traverse = null;
    if (replaying || event.hasUAVisualTransition) return;
    if (document.documentElement.dataset.vt) return;
    const state = event.state;
    // The router hears the step only once the screen it leaves has been captured.
    const update = () => {
      replaying = true;
      try {
        window.dispatchEvent(new PopStateEvent("popstate", { state }));
      } finally {
        replaying = false;
      }
      return true;
    };
    const cover = document.querySelector<HTMLElement>("[data-vt-cover]");
    const businessId = cover?.dataset.vtCover;
    // A step that stays on the profile (closing its gallery) is not a step back to the list.
    if (state?.ahiGallery) return;
    if (
      cover &&
      businessId &&
      window.location.pathname !== cover.dataset.vtPath &&
      cover.closest("#glavni-sadrzaj")?.getAttribute(sharedArrivedAttribute) !== "slide" &&
      returnToCard({ businessId, cover, update })
    ) {
      event.stopImmediatePropagation();
      return;
    }
    if (!step || !canFadePage()) return;
    event.stopImmediatePropagation();
    const flag = prefersReducedMotion() ? pageFlag : step;
    (flag === pageFlag ? fadePage : slidePage.bind(null, flag))(update, screenChanged());
  }

  document.addEventListener("click", onClick, true);
  // Capture on the window runs before the router's own listener.
  window.addEventListener("popstate", onPopState, true);
  nav?.addEventListener("navigate", onNavigate);
  return () => {
    nav?.removeEventListener("navigate", onNavigate);
    document.removeEventListener("click", onClick, true);
    window.removeEventListener("popstate", onPopState, true);
  };
}
