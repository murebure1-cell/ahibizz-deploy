"use client";

import { useEffect, useRef, useState } from "react";
import type { LiveTotals } from "../../lib/live-totals";

/**
 * The totals of "AhiBizz uživo", asked for again every 30 seconds while the page is seen.
 * `onGrow` says what grew, for the light on the globe.
 */
export function useLiveTotals(
  first: LiveTotals,
  onGrow?: (what: "business" | "member", next: LiveTotals) => void,
) {
  const [totals, setTotals] = useState(first);
  const known = useRef(first);
  const grow = useRef(onGrow);
  grow.current = onGrow;
  useEffect(() => {
    let live = true;
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      const next = await fetch("/api/uzivo")
        .then((answer) => (answer.ok ? (answer.json() as Promise<LiveTotals>) : null))
        .catch(() => null);
      if (!live || !next) return;
      const before = known.current;
      known.current = next;
      setTotals(next);
      if (next.businesses > before.businesses) grow.current?.("business", next);
      else if (next.members > before.members) grow.current?.("member", next);
    }, 30_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);
  return totals;
}
