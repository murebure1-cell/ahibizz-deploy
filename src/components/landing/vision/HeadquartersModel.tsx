"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { HeadquartersModelContent } from "../../../lib/landing";
import { Icon } from "../../Icon";
import styles from "./vision.module.css";

type ViewerProps = { labels: HeadquartersModelContent; onClose: () => void };

/** Shown when the viewer's code itself could not be fetched (a dropped connection, a redeploy). */
function ViewerUnavailable({ labels, onClose }: ViewerProps) {
  return (
    <div className={styles.viewer}>
      <div className={styles.loading}>
        <div className={styles.loadingBox}>
          <p className={styles.loadingTitle}>{labels.dialogTitle}</p>
          <img
            className={styles.unavailablePoster}
            src={labels.poster.src}
            width={labels.poster.width}
            height={labels.poster.height}
            alt={labels.poster.alt}
          />
          <p role="status">{labels.failed}</p>
          <button
            type="button"
            className="button button-primary"
            onClick={onClose}
            // biome-ignore lint/a11y/noAutofocus: the dialog's only control takes the focus.
            autoFocus
          >
            {labels.close}
          </button>
        </div>
      </div>
    </div>
  );
}

// three.js and the model come only with the viewer, and the viewer only when it is asked for.
// A chunk that fails to load gives the plain message above instead of breaking the page.
const HeadquartersViewer = dynamic<ViewerProps>(
  () => import("./HeadquartersViewer").catch(() => ({ default: ViewerUnavailable })),
  { ssr: false, loading: () => null },
);

/**
 * The still picture of the headquarters and the button that opens the 3D model over the whole
 * screen. Nothing of three.js or the model is fetched before the button is pressed. Escape, the
 * close button or the browser's back gesture on the dialog closes it, and the model is let go.
 * Labels arrive translated from the page.
 */
export function HeadquartersModel({ labels }: { labels: HeadquartersModelContent }) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const { poster } = labels;
  return (
    <div className={styles.model}>
      <figure className={styles.posterFrame}>
        <picture>
          <source media="(max-width: 640px)" srcSet={poster.phoneSrc} />
          {/* Two fixed, already optimised files: one for phones, one for wider screens. */}
          <img
            className={styles.poster}
            src={poster.src}
            width={poster.width}
            height={poster.height}
            alt={poster.alt}
            loading="lazy"
            decoding="async"
          />
        </picture>
        <figcaption className={styles.posterAction}>
          <button
            type="button"
            className={`button button-primary ${styles.openButton}`}
            onClick={() => setOpen(true)}
            aria-haspopup="dialog"
          >
            <Icon name="play" />
            {labels.open}
          </button>
          <span className={styles.openHint}>{labels.openHint}</span>
        </figcaption>
      </figure>

      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label={labels.dialogTitle}
        onClose={() => setOpen(false)}
      >
        {open && <HeadquartersViewer labels={labels} onClose={() => setOpen(false)} />}
      </dialog>
    </div>
  );
}
