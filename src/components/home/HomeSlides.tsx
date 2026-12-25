"use client";

import { Children, type ReactNode, useEffect, useRef, useState } from "react";
import styles from "./home-slides.module.css";

/** From one slide to the next. */
const everyMs = 4800;

/**
 * Slides that move by themselves and by finger, as the Play app's banner. They stand still under a
 * pointer or the keyboard's focus, and for whoever asked for less motion.
 */
export function HomeSlides({ children }: { children: ReactNode }) {
  const slides = Children.toArray(children);
  const count = slides.length;
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: every slide, also one brought by a finger, stands its full time.
  useEffect(() => {
    if (count < 2) return;
    const timer = window.setInterval(() => {
      const box = track.current;
      if (
        !box ||
        document.hidden ||
        box.contains(document.activeElement) ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
        (window.matchMedia("(hover: hover)").matches && box.matches(":hover"))
      )
        return;
      const next = (Math.round(Math.abs(box.scrollLeft) / box.clientWidth) + 1) % count;
      const side = getComputedStyle(box).direction === "rtl" ? -1 : 1;
      box.scrollTo({ left: side * next * box.clientWidth, behavior: "smooth" });
    }, everyMs);
    return () => window.clearInterval(timer);
  }, [count, at]);
  return (
    <>
      <div
        ref={track}
        className={styles.track}
        onScroll={({ currentTarget: box }) =>
          setAt(Math.round(Math.abs(box.scrollLeft) / box.clientWidth))
        }
      >
        {slides}
      </div>
      {count > 1 && (
        <div className={styles.dots} aria-hidden="true">
          {slides.map((_, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a dot is only its place.
            <span key={index} data-on={index === at || undefined} />
          ))}
        </div>
      )}
    </>
  );
}
