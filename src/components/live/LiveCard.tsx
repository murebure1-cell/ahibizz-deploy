"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { LiveGlobe } from "../../lib/live-globe";
import type { LiveTotals } from "../../lib/live-totals";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { LiveGlobeCanvas } from "./LiveGlobeCanvas";
import styles from "./live.module.css";
import { liveWords } from "./live-words";
import { Odometer } from "./Odometer";
import { useLiveTotals } from "./useLiveTotals";

/** "AhiBizz uživo" on Početna: the members, the other three numbers and the globe; it opens the screen. */
export function LiveCard({ first }: { first: LiveTotals }) {
  const t = useT();
  const globe = useRef<LiveGlobe | null>(null);
  const [roll, setRoll] = useState(0);
  const now = useLiveTotals(first, (what, next) =>
    globe.current?.greet(what === "business" ? next.newest : null),
  );
  const rest = [
    { value: now.businesses, word: liveWords.businesses },
    { value: now.cities, word: liveWords.cities },
    { value: now.countries, word: liveWords.countries },
  ];
  return (
    <Link href="/uzivo" className={`${styles.card} ${styles.home}`} data-vt-step="in">
      <LiveGlobeCanvas
        look="card"
        places={first.places}
        className={styles.cardGlobe}
        globe={globe}
        onStart={() => setRoll((n) => n + 1)}
      />
      <span className={styles.cardShade} />
      <span className={styles.cardTop}>
        <i className={styles.pulse} />
        {t("Uživo na AhiBizzu")}
        <Icon name="chevron" />
      </span>
      <Odometer className={styles.cardBig} value={now.members} roll={roll} delay={2000} />
      <span className={styles.cardWord}>{t(liveWords.members(now.members))}</span>
      <span className={styles.cardRest}>
        {rest.map(({ value, word }, index) => (
          <span key={index === 0 ? "businesses" : index === 1 ? "cities" : "countries"}>
            <Odometer value={value} roll={roll} delay={2200 + index * 220} /> {t(word(value))}
          </span>
        ))}
      </span>
    </Link>
  );
}
