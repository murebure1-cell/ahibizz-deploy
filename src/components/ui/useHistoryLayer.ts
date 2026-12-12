"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A layer that opens over a page (all photos, one photo, all reviews) and is kept in the
 * browser's history: the phone's back closes the layer instead of leaving the page, and forward
 * opens it again. The layer's value lives under `key` in `history.state`, beside whatever the
 * router keeps there; `read` accepts what this page may show and answers null for anything else.
 */
export function useHistoryLayer<T>(key: string, read: (value: unknown) => T | null) {
  const [value, setValue] = useState<T | null>(null);
  const reader = useRef(read);
  reader.current = read;
  const stored = useCallback(
    () => reader.current((window.history.state as Record<string, unknown> | null)?.[key]),
    [key],
  );
  useEffect(() => {
    const restore = () => setValue(stored());
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [stored]);
  /** Opens the layer, or changes what an open layer shows without a new step in the history. */
  const show = useCallback(
    (next: T) => {
      const state = { ...window.history.state, [key]: next };
      if (stored() === null) window.history.pushState(state, "");
      else window.history.replaceState(state, "");
      setValue(next);
    },
    [key, stored],
  );
  /** Closes the layer by going back over its own step; popstate then clears the value. */
  const hide = useCallback(() => {
    if (stored() === null) setValue(null);
    else window.history.back();
  }, [stored]);
  return [value, show, hide] as const;
}
