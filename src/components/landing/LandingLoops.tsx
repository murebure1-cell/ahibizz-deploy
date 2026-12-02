"use client";

import { useEffect } from "react";

/**
 * The landing page's loops run only while they are on the screen (approved drawing of
 * 2026-12-02: the sign-up in the heading's phone, the Ahi clip, the five steps and Ahi bot).
 * An element marked `data-loop` gets `data-loop="run"` while any part of it is on the screen
 * and `data-loop="wait"` while it is off it, which pauses its animations (landing.module.css).
 * Its resting state, and the state under reduced motion, is its last frame. Without script or
 * IntersectionObserver the loops simply run; under reduced motion nothing moves at all.
 */
export function LandingLoops() {
  useEffect(() => {
    if (
      typeof IntersectionObserver === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const loops = Array.from(document.querySelectorAll<HTMLElement>("[data-loop]"));
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const element = entry.target as HTMLElement;
        element.dataset.loop = entry.isIntersecting ? "run" : "wait";
      }
    });
    for (const element of loops) {
      element.dataset.loop = "wait";
      observer.observe(element);
    }
    return () => {
      observer.disconnect();
      for (const element of loops) element.dataset.loop = "";
    };
  }, []);
  return null;
}
