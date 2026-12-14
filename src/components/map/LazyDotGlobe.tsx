"use client";

import { type ComponentProps, useEffect, useRef, useState } from "react";
import type { DotGlobe as Globe } from "./DotGlobe";
import styles from "./dot-globe.module.css";

/**
 * DotGlobe, loaded only when it comes near the screen: the page is drawn and answers taps
 * before the globe's code and its land outline are fetched. Until then the empty ball stands
 * in its place at the same size.
 */
export function LazyDotGlobe(props: ComponentProps<typeof Globe>) {
  const holder = useRef<HTMLDivElement>(null);
  const [Loaded, setLoaded] = useState<typeof Globe | null>(null);
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    let gone = false;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        watch.disconnect();
        void import("./DotGlobe").then((module) => {
          if (!gone) setLoaded(() => module.DotGlobe);
        });
      },
      { rootMargin: "400px" },
    );
    watch.observe(element);
    return () => {
      gone = true;
      watch.disconnect();
    };
  }, []);
  if (Loaded) return <Loaded {...props} />;
  return (
    <div ref={holder} className={`${styles.globe} ${props.className ?? ""}`} aria-hidden="true">
      <span className={styles.ball} />
      <span className={styles.rim} />
    </div>
  );
}
