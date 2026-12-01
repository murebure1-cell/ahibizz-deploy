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

/** True in a browser with View Transitions, when motion is welcome. */
export function canShareTransition(): boolean {
  if (typeof document === "undefined") return false;
  const doc = document as TransitionDocument;
  return typeof doc.startViewTransition === "function" && !prefersReducedMotion();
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
        if (root.dataset.vt === sharedTransitionFlag) delete root.dataset.vt;
      }, sharedSettleMs);
    });
}
