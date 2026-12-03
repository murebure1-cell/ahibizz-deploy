"use client";

import dynamic from "next/dynamic";
import { type RefObject, useEffect, useRef, useState } from "react";
import type { HeadquartersModelContent } from "../../../lib/landing";
import styles from "./vision.module.css";

type ViewerProps = { labels: HeadquartersModelContent; frame: RefObject<HTMLElement | null> };

/** Shown when the viewer's code itself could not be fetched (a dropped connection, a redeploy). */
function ViewerUnavailable({ labels }: ViewerProps) {
  return (
    <div className={styles.notice}>
      <p role="status">{labels.failed}</p>
    </div>
  );
}

// three.js and the model come only with the viewer, and the viewer only when the picture comes
// near the screen. A chunk that fails to load leaves the picture with a short note.
const HeadquartersViewer = dynamic<ViewerProps>(
  () => import("./HeadquartersViewer").catch(() => ({ default: ViewerUnavailable })),
  { ssr: false, loading: () => null },
);

/** How far ahead of the screen the model starts to load. */
const NEAR = "400px 0px";

/**
 * The headquarters in the page: the still picture shows at once, and when it comes within
 * 400px of the screen the 3D model loads in the same frame and takes its place, with the drive
 * around the building already running. A visitor who never scrolls this far loads nothing of it.
 * Labels arrive translated from the page.
 */
export function HeadquartersModel({ labels }: { labels: HeadquartersModelContent }) {
  const frame = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const element = frame.current;
    if (!element || near) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setNear(true);
      },
      { rootMargin: NEAR },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  const { poster } = labels;
  return (
    <figure ref={frame} className={styles.frame} aria-label={labels.title}>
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
      {near && <HeadquartersViewer labels={labels} frame={frame} />}
    </figure>
  );
}
