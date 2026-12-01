"use client";

import { useEffect } from "react";

/**
 * The landing header fades in once, on the document's first load (AnimWebUlaz). Each landing
 * page draws its own header, so a move from "/" to "/ekosistem" mounts it again; once its fade
 * has finished, `data-landing-header="shown"` on <html> keeps every later header standing
 * (landing.module.css). Under reduced motion or without the fade the mark is set at once.
 */
export function LandingHeaderArrival() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.dataset.landingHeader === "shown") return;
    let done = false;
    const mark = () => {
      if (done) return;
      done = true;
      root.dataset.landingHeader = "shown";
    };
    const header = document.querySelector<HTMLElement>("[data-landing-header]");
    const fades = header?.getAnimations?.() ?? [];
    if (fades.length === 0) {
      mark();
      return;
    }
    Promise.all(fades.map((animation) => animation.finished)).then(mark, mark);
  }, []);
  return null;
}
