"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { msg } from "../../lib/i18n/translate";
import { AhiLogo } from "../brand/AhiLogo";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { introSeenKey } from "./IntroOnce";
import styles from "./intro.module.css";

const slides: { title: string; text: string; icon: IconName }[] = [
  {
    title: msg("Pronađi pravu uslugu."),
    text: msg("Restorani, majstori, smještaj i vozila u tvom gradu, na listi ili na mapi."),
    icon: "search",
  },
  {
    title: msg("Dogovori se direktno."),
    text: msg("Piši djelatnostima, zakaži termin ili rezerviši noćenje. Plaćaš kod djelatnosti."),
    icon: "message",
  },
  {
    title: msg("Naša mreža, naša snaga."),
    text: msg("Objavi svoju djelatnost i budi tamo gdje te ljudi traže."),
    icon: "shop",
  },
];

/** Twelve dots on the orbit, every third one large, as drawn. */
const orbit = Array.from({ length: 12 }, (_, k) => {
  const a = (k / 12) * Math.PI * 2;
  return {
    k,
    x: Math.round(1500 + Math.cos(a) * 1280) / 10,
    y: Math.round(1500 + Math.sin(a) * 1280) / 10,
    big: k % 3 === 0,
  };
});

/** Where the intro leads: signing in, which links on to making an account. Open while closed. */
const onward = "/prijava";

/**
 * The intro with slides (UlazApp "uvod"): logo and "Preskoči", the orbit with the slide's icon,
 * title and text, the dots and "Dalje"; the last slide's button says "Počni". A swipe, the arrow
 * keys or a dot changes the slide.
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
        <div className={styles.top}>
          <AhiLogo className={styles.logo} />
          <Link href={onward} className={styles.skip}>
            {t("Preskoči")}
          </Link>
        </div>

        <div className={styles.art}>
          <div className={styles.ring}>
            <svg
              className={styles.orbit}
              viewBox="0 0 300 300"
              aria-hidden="true"
              style={{ "--turn": `${index * 0.5}rad` } as CSSProperties}
            >
              <circle className={styles.path} cx="150" cy="150" r="128" />
              <circle className={styles.core} cx="150" cy="150" r="86" />
              <g className={styles.dots}>
                {orbit.map((dot) => (
                  <circle
                    key={dot.k}
                    cx={dot.x}
                    cy={dot.y}
                    r={dot.big ? 6 : 3.5}
                    opacity={dot.big ? 1 : 0.5}
                  />
                ))}
              </g>
            </svg>
            <Icon key={index} name={slide.icon} className={styles.icon} strokeWidth={1.6} />
          </div>
        </div>

        <div className={styles.copy} aria-live="polite">
          <div key={index} className={styles.slide} data-way={way}>
            <h1>{t(slide.title)}</h1>
            <p>{t(slide.text)}</p>
          </div>
        </div>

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
