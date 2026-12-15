"use client";

import { type ReactNode, useEffect, useState } from "react";
import { crossfadeMs } from "../../lib/motion";
import styles from "./skeleton-swap.module.css";

/**
 * Shows `skeleton` while loading. When the content arrives the placeholder stays a moment on top
 * and fades out while the content arrives under it (AnimLista l-sk / l-r*); put `data-stagger`
 * on the list so its rows rise one after another. Under reduced motion the swap is immediate.
 */
export function SkeletonSwap({
  loading,
  skeleton,
  children,
  className,
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [previous, setPrevious] = useState(loading);
  const [leaving, setLeaving] = useState(false);
  if (previous !== loading) {
    setPrevious(loading);
    // Reduced motion still crossfades (motion.css): only the rise is left out.
    setLeaving(previous && !loading);
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(false), crossfadeMs);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  return (
    <div className={[styles.swap, className].filter(Boolean).join(" ")}>
      {loading ? skeleton : children}
      {!loading && leaving && (
        <div className={styles.leaving} data-skeleton-leaving="" aria-hidden="true" inert>
          {skeleton}
        </div>
      )}
    </div>
  );
}
