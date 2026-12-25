"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import { useT } from "../i18n/LocaleProvider";
import { introSeenKey } from "./IntroOnce";
import styles from "./intro.module.css";

/** The three slides of the Play app (uvod-slajd), with the same photographs. */
const slides = [
  {
    title: msg("Sve na jednom mjestu."),
    text: msg("Restorani, majstori, smještaj i vozila u tvom gradu, na listi ili na mapi."),
    photo: "/images/uvod/namjestaj.webp",
  },
  {
    title: msg("Dogovori se direktno."),
    text: msg("Piši djelatnosti, zakaži termin ili pošalji zahtjev, bez posrednika."),
    photo: "/images/uvod/pekara.webp",
  },
  {
    title: msg("Naša mreža, naša snaga."),
    text: msg("Objavi svoju djelatnost i budi tamo gdje te ljudi traže."),
    photo: "/images/uvod/dogovor.webp",
  },
];

/** Where the intro leads: signing in, which links on to making an account. Open while closed. */
const onward = "/prijava";

/**
 * The intro with slides, as in the Play app: the slide's photograph running into the page with
 * "Preskoči" over it, the dots, title and text, and "Dalje"; the last slide's button says "Počni".
 * A swipe, the arrow keys or a dot changes the slide.
 */
export function IntroSlides() {
  const t = useT();
  const [index, setIndex] = useState(0);
  const [way, setWay] = useState<1 | -1>(1);
  const start = useRef<{ x: number; y: number } | null>(null);
  const last = index === slides.length - 1;
  const slide = slides[index] as (typeof slides)[number];

  const show = (next: number) => {
    if (next < 0 || next >= slides.length || next === index) return;
    setWay(next > index ? 1 : -1);
    setIndex(next);
  };
  const showRef = useRef(show);
  showRef.current = show;
  const indexRef = useRef(index);
  indexRef.current = index;

  useEffect(() => {
    try {
      window.localStorage.setItem(introSeenKey, String(Date.now()));
    } catch {
      // Storage is closed: the intro may come again, which does no harm.
    }
    const key = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const rtl = document.documentElement.dir === "rtl";
      const forward = (event.key === "ArrowRight") !== rtl;
      showRef.current(indexRef.current + (forward ? 1 : -1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return (
    <main
      id="glavni-sadrzaj"
      className={styles.screen}
      aria-label={t("Uvod")}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse") return;
        start.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
      onPointerUp={(event) => {
        const from = start.current;
        start.current = null;
        if (!from) return;
        const dx = event.clientX - from.x;
        if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(event.clientY - from.y)) return;
        const rtl = document.documentElement.dir === "rtl";
        show(index + (dx < 0 !== rtl ? 1 : -1));
      }}
    >
      <div className={styles.column}>
        <div className={styles.art} aria-hidden="true">
          {/* All three are there from the start, so the next photograph is loaded when it comes. */}
          {slides.map((item, k) => (
            <span
              key={item.photo}
              className={styles.photo}
              data-on={k === index ? "" : undefined}
              style={{ backgroundImage: `url(${item.photo})` }}
            />
          ))}
        </div>
        <Link href={onward} className={styles.skip}>
          {t("Preskoči")}
        </Link>

        <div className={styles.pager}>
          {slides.map((item, k) => (
            <button
              key={item.title}
              type="button"
              className={styles.page}
              aria-label={t("Korak {count}", { count: k + 1 })}
              aria-current={k === index ? "step" : undefined}
              onClick={() => show(k)}
            />
          ))}
        </div>

        <div className={styles.copy} aria-live="polite">
          <div key={index} className={styles.slide} data-way={way}>
            <h1>{t(slide.title)}</h1>
            <p>{t(slide.text)}</p>
          </div>
        </div>

        {last ? (
          <Link href={onward} className={styles.next}>
            {t("Počni")}
          </Link>
        ) : (
          <button type="button" className={styles.next} onClick={() => show(index + 1)}>
            {t("Dalje")}
          </button>
        )}
      </div>
    </main>
  );
}
