"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import styles from "./screen-layer.module.css";

/**
 * A screen that opens over the page it belongs to and covers it whole: it comes up from the foot
 * of the screen as a sheet does and goes away the same way. Three looks: "screen" is a page of
 * its own (all photos), "viewer" is the dark stage of one photo, and "modal" is a screen on a
 * phone and a card in the middle of a wide screen (all reviews). Escape and, for the card, a
 * press beside it ask to close; the caller decides, so the step in the history stays in step.
 */
export function ScreenLayer({
  open,
  onClose,
  look = "screen",
  label,
  labelledBy,
  onKeyDown,
  children,
}: {
  open: boolean;
  onClose: () => void;
  look?: "screen" | "viewer" | "modal";
  /** The layer's name for a screen reader, where no heading inside names it. */
  label?: string;
  /** The id of the heading that names the layer. */
  labelledBy?: string;
  onKeyDown?: (event: KeyboardEvent<HTMLDialogElement>) => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(onClose);
  closing.current = onClose;
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  // The dialog itself is only hit beside its content: on the backdrop of the card.
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const pressed = (event: MouseEvent) => {
      if (event.target === element) closing.current();
    };
    element.addEventListener("click", pressed);
    return () => element.removeEventListener("click", pressed);
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.layer}
      data-look={look}
      aria-label={label}
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        // Escape asks; the caller closes, so its state and the history never disagree.
        event.preventDefault();
        onClose();
      }}
      // A browser that closes the dialog on its own (a second Escape) is followed, not fought.
      onClose={() => closing.current()}
      onKeyDown={onKeyDown}
    >
      {children}
    </dialog>
  );
}

export const screenLayerStyles = styles;
