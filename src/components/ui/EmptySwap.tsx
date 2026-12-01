"use client";

import type { ReactNode } from "react";
import { emptyArrivalMs, emptyLeaveMs } from "../../lib/motion";
import styles from "./empty-swap.module.css";
import { useLeaving } from "./presence";

/**
 * Shows `emptyView` while there is nothing, and `children` once there is (AnimPraznoPuno). When
 * the first item arrives the empty block stays a moment on top, fading and rising 8 px, while
 * the list's rows (put `data-stagger` on the list) rise under it 60 ms apart. Under reduced
 * motion the swap is immediate. Going back to empty is immediate too.
 */
export function EmptySwap({
  empty,
  emptyView,
  children,
  className,
}: {
  empty: boolean;
  emptyView: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const leaving = useLeaving(!empty, emptyLeaveMs);
  const arriving = useLeaving(!empty, emptyArrivalMs);
  return (
    <div
      className={[styles.swap, arriving && styles.arriving, className].filter(Boolean).join(" ")}
    >
      {empty ? emptyView : children}
      {!empty && leaving && (
        <div className={styles.leaving} data-empty-leaving="" aria-hidden="true" inert>
          {emptyView}
        </div>
      )}
    </div>
  );
}
