"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { countUpMs, countUpValue, prefersReducedMotion } from "../../lib/motion";
import { localNumber } from "../../lib/number-format";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./count-up.module.css";

/** Counting up is switched off; kept as one switch so it can return on the owner's word. */
const countingUp = false;

const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The number to show while counting from `from` to `value`. The server renders the final value;
 * the count runs once, when the number is in view, never under reduced motion. A later change
 * of `value` counts on from the number on screen.
 */
export function useCountUp(
  value: number,
  { duration = countUpMs, from = 0 }: { duration?: number; from?: number } = {},
) {
  const [shown, setShown] = useState(value);
  const element = useRef<HTMLElement | null>(null);
  const onScreen = useRef(value);
  const started = useRef(false);
  useBeforePaint(() => {
    // Owner, 2026-12-15: numbers no longer count up; they show their value at once.
    if (!countingUp || !Number.isFinite(value) || prefersReducedMotion()) {
      onScreen.current = value;
      setShown(value);
      return;
    }
    const start = started.current ? onScreen.current : from;
    if (start === value) {
      started.current = true;
      onScreen.current = value;
      setShown(value);
      return;
    }
    let frame = 0,
      observer: IntersectionObserver | null = null;
    const run = () => {
      started.current = true;
      onScreen.current = start;
      setShown(start);
      const begin = performance.now();
      const tick = (now: number) => {
        const next = countUpValue(value, now - begin, duration, start);
        onScreen.current = next;
        setShown(next);
        if (next !== value) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const target = element.current;
    const inView = (box: DOMRect) => box.bottom > 0 && box.top < window.innerHeight;
    if (started.current || !target || typeof IntersectionObserver !== "function") run();
    else if (inView(target.getBoundingClientRect())) run();
    else {
      observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer?.disconnect();
        observer = null;
        run();
      });
      observer.observe(target);
    }
    return () => {
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, duration, from]);
  return { ref: element, value: shown };
}

/**
 * A number that counts up when it comes into view. Assistive technology and the server get only
 * the final value; the moving digits are hidden from it. Formatted in the reader's language with
 * the app's own formatter.
 */
export function CountUp({
  value,
  format,
  duration,
  fraction,
  className,
}: {
  value: number;
  format?: (value: number) => string;
  duration?: number;
  /** Always this many decimals (a price: 29,90). */
  fraction?: number;
  className?: string;
}) {
  const { locale } = useI18n();
  const write =
    format ??
    ((number: number) =>
      localNumber(
        locale,
        number,
        fraction === undefined
          ? { maximumFractionDigits: Number.isInteger(value) ? 0 : 2 }
          : { minimumFractionDigits: fraction, maximumFractionDigits: fraction },
      ));
  const { ref, value: shown } = useCountUp(value, { duration });
  return (
    <span ref={ref} className={className} data-count-up="">
      <span aria-hidden="true">{write(shown)}</span>
      <span className={styles.hidden}>{write(value)}</span>
    </span>
  );
}
