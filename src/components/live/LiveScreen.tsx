"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import type { LiveGlobe } from "../../lib/live-globe";
import { type LiveTotals, nextGoal } from "../../lib/live-totals";
import { ShareButton } from "../directory/ShareButton";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { BackLink } from "../ui/BackLink";
import { LiveGlobeCanvas } from "./LiveGlobeCanvas";
import styles from "./live.module.css";
import { liveWords } from "./live-words";
import { Odometer } from "./Odometer";
import { useLiveTotals } from "./useLiveTotals";

/** "AhiBizz uživo", the whole screen: always the dark of space, in both themes. */
export function LiveScreen({ first, homeHref }: { first: LiveTotals; homeHref: string }) {
  const t = useT();
  const globe = useRef<LiveGlobe | null>(null);
  const [roll, setRoll] = useState(0);
  const [filled, setFilled] = useState(false);
  const [news, setNews] = useState("");
  const now = useLiveTotals(first, (what, next) => {
    globe.current?.greet(what === "business" ? next.newest : null);
    setNews(
      what === "business"
        ? [t("Nova djelatnost"), next.newest?.city].filter(Boolean).join(" · ")
        : t("Novi član"),
    );
  });
  useEffect(() => {
    if (!news) return;
    const timer = window.setTimeout(() => setNews(""), 3200);
    return () => window.clearTimeout(timer);
  }, [news]);
  useEffect(() => {
    if (!roll) return;
    const timer = window.setTimeout(() => setFilled(true), 2700);
    return () => window.clearTimeout(timer);
  }, [roll]);
  const goal = nextGoal(now.businesses);
  const left = goal - now.businesses;
  const parts = [
    { key: "businesses", value: now.businesses, word: liveWords.businesses },
    { key: "cities", value: now.cities, word: liveWords.cities },
    { key: "countries", value: now.countries, word: liveWords.countries },
  ];
  return (
    <main id="glavni-sadrzaj" className={styles.screen}>
      <h1 className={styles.srOnly}>{t("AhiBizz uživo")}</h1>
      <LiveGlobeCanvas
        look="screen"
        places={first.places}
        className={styles.globe}
        globe={globe}
        onStart={() => setRoll((n) => n + 1)}
      />
      <span className={styles.shade} />
      <header className={styles.top}>
        <BackLink href={homeHref} className={styles.round} aria-label={t("Nazad")}>
          <Icon name="chevron" />
        </BackLink>
        <span className={styles.live}>
          <i className={styles.pulse} />
          {t("Uživo")}
        </span>
        <ShareButton
          title={t("AhiBizz uživo")}
          path="/uzivo"
          className={styles.round}
          statusClassName={styles.shareStatus}
        />
      </header>
      <div className={styles.news} role="status">
        <span data-on={news ? "" : undefined}>
          <Icon name="check" />
          {news}
        </span>
      </div>
      <div className={styles.info}>
        <Odometer className={styles.big} value={now.members} roll={roll} delay={2600} />
        <p className={styles.bigWord}>{t(liveWords.membersOn(now.members))}</p>
        <div className={styles.sheet}>
          <Link href="/mapa" className={styles.three} data-vt-step="in">
            {parts.map(({ key, value, word }, index) => (
              <span key={key}>
                <Odometer
                  className={styles.small}
                  value={value}
                  roll={roll}
                  delay={2800 + index * 220}
                />
                <span>{t(word(value))}</span>
              </span>
            ))}
          </Link>
          <div className={styles.goal}>
            <span className={styles.ring} aria-hidden="true">
              <svg viewBox="0 0 46 46" aria-hidden="true">
                <circle cx="23" cy="23" r="20.25" />
                <circle
                  cx="23"
                  cy="23"
                  r="20.25"
                  pathLength={1}
                  style={{ strokeDashoffset: filled ? 1 - now.businesses / goal : 1 }}
                />
              </svg>
              <b>{now.businesses}</b>
            </span>
            <p>
              <b>
                {t(
                  bosnianForm(
                    left,
                    msg("Još {count} djelatnost"),
                    msg("Još {count} djelatnosti"),
                    msg("Još {count} djelatnosti"),
                  ),
                  { count: left },
                )}
              </b>
              <span>{t("do {goal}", { goal })}</span>
            </p>
          </div>
        </div>
        <Link
          className={styles.add}
          href="/nalog?odjeljak=djelatnosti&novo=1"
          prefetch={false}
          data-vt-step="in"
        >
          {t("Dodaj svoju djelatnost")}
        </Link>
      </div>
    </main>
  );
}
