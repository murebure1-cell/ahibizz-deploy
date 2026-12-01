"use client";

import { useEffect, useState } from "react";
import { crossfadeMs, prefersReducedMotion } from "../../lib/motion";

/**
 * True for `ms` after `arrived` turns true, so the view it replaces (a form giving way to its
 * success) can fade out before it unmounts. Under reduced motion it never holds anything back.
 */
export function useLeaving(arrived: boolean, ms = crossfadeMs): boolean {
  const [previous, setPrevious] = useState(arrived);
  const [leaving, setLeaving] = useState(false);
  if (previous !== arrived) {
    setPrevious(arrived);
    setLeaving(arrived && !prefersReducedMotion());
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(false), ms);
    return () => window.clearTimeout(timer);
  }, [leaving, ms]);
  return leaving;
}

/**
 * Keeps the last value on screen for `ms` after `value` becomes null, so a card can play its exit
 * before it unmounts. `leaving` is true during that time. Under reduced motion it goes at once.
 */
export function useLingering<T>(
  value: T | null,
  ms: number,
): { shown: T | null; leaving: boolean } {
  const [shown, setShown] = useState(value);
  const [leaving, setLeaving] = useState(false);
  if (value !== null && (shown !== value || leaving)) {
    setShown(value);
    setLeaving(false);
  } else if (value === null && shown !== null && !leaving) {
    if (prefersReducedMotion()) setShown(null);
    else setLeaving(true);
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => {
      setShown(null);
      setLeaving(false);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [leaving, ms]);
  return { shown, leaving };
}
