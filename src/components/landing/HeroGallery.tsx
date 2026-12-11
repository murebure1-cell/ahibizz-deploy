"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import styles from "./landing-hero.module.css";

/**
 * The heading's photos on a phone (prototype galerija-tel): one photo across the width, swiped
 * sideways, with "1 / 5" in its corner. A picture only: the row is hidden from screen readers
 * and the photos say nothing a reader would miss.
 */
export function HeroGallery({ photos }: { photos: readonly string[] }) {
  const row = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(1);
  const onScroll = () => {
    const element = row.current;
    if (!element) return;
    const x = Math.abs(element.scrollLeft);
    setShown(Math.round(x / Math.max(1, element.clientWidth)) + 1);
  };
  return (
    <div className={styles.phoneGallery} aria-hidden="true">
      <div className={styles.phoneRow} ref={row} onScroll={onScroll}>
        {photos.map((src, index) => (
          <Image
            key={src}
            src={src}
            alt=""
            width={720}
            height={540}
            unoptimized
            loading={index === 0 ? "eager" : "lazy"}
          />
        ))}
      </div>
      <span className={styles.counter} dir="ltr">
        {shown} / {photos.length}
      </span>
    </div>
  );
}
