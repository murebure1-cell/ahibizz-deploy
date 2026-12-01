"use client";

import { useEffect } from "react";

/**
 * Sections of the landing page rise once as they scroll into view (WebPocetna wp-sec, wp-card).
 * The page is drawn complete on the server: only here, after hydration and only when motion is
 * welcome, does an element still below the screen get `data-reveal-state="wait"`, and the
 * moment it enters the screen "in", which plays the rise (landing.module.css). Without script,
 * under reduced motion or without IntersectionObserver nothing is ever hidden.
 *
 * `data-reveal` on an element rises that element; `data-reveal="stagger"` rises each child,
 * the ones that come into view together 80 ms apart, so a row of cards follows one another on
 * a wide screen and each card rises on its own when they stand in a column on a phone.
 * `data-reveal="loop"` marks a looping picture that stays visible and only waits, paused by its
 * own CSS, until it comes into view (the sign-up in the heading's phone on a small screen).
 *
 * The packages' motion (AnimWebPaketi) starts here as well: an element with `data-roll` (the
 * rolling digits of a price) or `data-wipe` ("Po dogovoru") that is still below the screen is
 * set to "wait" and to "run" as it enters, which plays its roll or wipe (src/app/motion.css).
 */
export function LandingReveal() {
  useEffect(() => {
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const targets: HTMLElement[] = [];
    for (const element of document.querySelectorAll<HTMLElement>("[data-reveal]")) {
      if (element.dataset.reveal === "stagger")
        targets.push(...Array.from(element.children, (child) => child as HTMLElement));
      else targets.push(element);
    }
    function reveal(element: HTMLElement, index: number) {
      element.style.setProperty("--reveal-i", String(Math.min(index, 5)));
      element.dataset.revealState = "in";
      observer.unobserve(element);
    }
    // A link reached with Tab can stop just below the observed area; what holds focus is shown.
    function onFocusIn(event: FocusEvent) {
      if (!(event.target instanceof Element)) return;
      const element = event.target.closest<HTMLElement>('[data-reveal-state="wait"]');
      if (!element) return;
      reveal(element, 0);
      for (const motion of element.querySelectorAll<HTMLElement>(
        '[data-roll="wait"], [data-wipe="wait"]',
      ))
        run(motion);
    }
    // A roll or a wipe plays once, the moment its element comes into view.
    function run(element: HTMLElement) {
      if (element.dataset.roll === "wait") element.dataset.roll = "run";
      if (element.dataset.wipe === "wait") element.dataset.wipe = "run";
      motionObserver.unobserve(element);
    }
    const motionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) run(entry.target as HTMLElement);
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    const observer = new IntersectionObserver(
      (entries) => {
        let index = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          reveal(entry.target as HTMLElement, index);
          index += 1;
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    const waiting: HTMLElement[] = [];
    for (const element of targets) {
      // What is already on the screen, or above it after a restored scroll, stays as it is.
      if (element.getBoundingClientRect().top < window.innerHeight) continue;
      element.dataset.revealState = "wait";
      waiting.push(element);
      observer.observe(element);
    }
    const motions: HTMLElement[] = [];
    for (const element of document.querySelectorAll<HTMLElement>("[data-roll], [data-wipe]")) {
      if (element.getBoundingClientRect().top < window.innerHeight) continue;
      if (element.dataset.roll !== undefined) element.dataset.roll = "wait";
      if (element.dataset.wipe !== undefined) element.dataset.wipe = "wait";
      motions.push(element);
      motionObserver.observe(element);
    }
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      observer.disconnect();
      motionObserver.disconnect();
      for (const element of waiting)
        if (element.dataset.revealState === "wait") delete element.dataset.revealState;
      for (const element of motions) {
        if (element.dataset.roll === "wait") element.dataset.roll = "";
        if (element.dataset.wipe === "wait") element.dataset.wipe = "";
      }
    };
  }, []);
  return null;
}
