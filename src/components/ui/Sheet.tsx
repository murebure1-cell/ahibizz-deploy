"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { Icon } from "../Icon";
import styles from "./sheet.module.css";

/**
 * A sheet that comes up from the foot of the screen over the page it belongs to: a handle, the
 * title in the middle of its top row (prototype "lg-glava"), a way to close it at the end, then
 * its content. A sheet with a step behind the one shown passes `onBack`, and a round arrow back
 * stands at the start of the row. On a wide screen it is a card in the middle. A press beside it
 * and Escape close it.
 */
export function Sheet({
  open,
  onClose,
  title,
  closeLabel,
  onBack,
  backLabel,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  /** The way to the step before this one, inside the same sheet. */
  onBack?: () => void;
  /** The name of that way, for a screen reader ("Nazad"). */
  backLabel?: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const shownTitle = useRef(title);
  const heading = useId();
  const closing = useRef(onClose);
  closing.current = onClose;
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  // A sheet that turns into its next step (or back) says so: focus moves to the new title, as
  // the prototype does, so a screen reader reads where the person now is.
  useEffect(() => {
    if (shownTitle.current === title) return;
    shownTitle.current = title;
    if (dialog.current?.open) titleRef.current?.focus({ preventScroll: true });
  }, [title]);
  // A press beside the sheet closes it: the dialog itself is only hit beside its content, on
  // its backdrop. Escape is the dialog's own way out for a keyboard.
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
    <dialog ref={dialog} className={styles.sheet} aria-labelledby={heading} onClose={onClose}>
      <div className={styles.body}>
        <span className={styles.handle} aria-hidden="true" />
        <div className={styles.head}>
          {onBack ? (
            <button type="button" className={styles.round} aria-label={backLabel} onClick={onBack}>
              <Icon name="chevron" className={styles.backIcon} />
            </button>
          ) : (
            <span aria-hidden="true" />
          )}
          <h2 id={heading} ref={titleRef} tabIndex={-1}>
            {title}
          </h2>
          <button type="button" className={styles.round} aria-label={closeLabel} onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
