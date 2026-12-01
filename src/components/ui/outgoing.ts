"use client";

import { useEffect, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";

/**
 * When `key` changes, the content shown for the previous key (`current` as it was in that
 * render) is returned for `ms`, so it can fade out before the new content takes its place
 * (AnimKalendar ka-old: the old day's times leave before the new ones rise). Pass null for
 * content that should not linger. Under reduced motion nothing is held back.
 */
export function useOutgoing<T>(key: string, current: T | null, ms: number): T | null {
  const [shownKey, setShownKey] = useState(key);
  const [outgoing, setOutgoing] = useState<{ value: T } | null>(null);
  if (shownKey !== key) {
    setShownKey(key);
    setOutgoing(current === null || prefersReducedMotion() ? null : { value: current });
  }
  useEffect(() => {
    if (!outgoing) return;
    const timer = window.setTimeout(() => setOutgoing(null), ms);
    return () => window.clearTimeout(timer);
  }, [outgoing, ms]);
  return outgoing ? outgoing.value : null;
}
