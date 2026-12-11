"use client";

import { useEffect, useState } from "react";
import { useT } from "../i18n/LocaleProvider";
import shared from "./landing.module.css";
import { WebIcon } from "./web-icons";

/**
 * The two round arrows above a row of cards (prototype strelice): each moves the row by most of
 * its width and is switched off at its end. The row itself scrolls by touch, trackpad and the
 * keyboard as well; the arrows are hidden on a phone, where the row is swiped.
 */
export function RowArrows({ target }: { target: string }) {
  const t = useT();
  const [edges, setEdges] = useState({ start: true, end: false });
  useEffect(() => {
    const row = document.getElementById(target);
    if (!row) return;
    const read = () => {
      const max = row.scrollWidth - row.clientWidth;
      const x = Math.abs(row.scrollLeft);
      setEdges({ start: x < 4, end: x > max - 4 });
    };
    read();
    row.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    return () => {
      row.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
    };
  }, [target]);
  const move = (direction: 1 | -1) => {
    const row = document.getElementById(target);
    if (!row) return;
    // In Arabic the row starts on the right, so "next" scrolls the other way.
    const rtl = getComputedStyle(row).direction === "rtl";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollBy({
      left: direction * (rtl ? -1 : 1) * row.clientWidth * 0.9,
      behavior: reduce ? "auto" : "smooth",
    });
  };
  return (
    <div className={shared.arrows}>
      <button
        type="button"
        className={shared.round}
        data-look="outline"
        aria-label={t("Prethodni")}
        aria-controls={target}
        disabled={edges.start}
        onClick={() => move(-1)}
      >
        <WebIcon name="back" />
      </button>
      <button
        type="button"
        className={shared.round}
        data-look="outline"
        aria-label={t("Sljedeći")}
        aria-controls={target}
        disabled={edges.end}
        onClick={() => move(1)}
      >
        <WebIcon name="next" />
      </button>
    </div>
  );
}
