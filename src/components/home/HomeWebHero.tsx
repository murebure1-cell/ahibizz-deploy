import Form from "next/form";
import Link from "next/link";
import type { ReactNode } from "react";
import { msg, type Translate } from "../../lib/i18n/translate";
import { AhiLogo } from "../brand/AhiLogo";
import { Icon } from "../Icon";
import styles from "./home-web.module.css";

/**
 * "Često traženo": the label is translated, the search keeps the Bosnian term, because the
 * directory's names and categories are written in Bosnian.
 */
export const homePopularSearches = [
  { label: msg("Hidžama"), query: "Hidžama" },
  { label: msg("Frizer"), query: "Frizer" },
  { label: msg("Automehaničar"), query: "Automehaničar" },
  { label: msg("Ćevapi"), query: "Ćevapi" },
  { label: msg("Mesnica"), query: "Mesnica" },
] as const;

export function homePopularHref(query: string, place = ""): string {
  return `/pretraga?${new URLSearchParams({ q: query, ...(place ? { mjesto: place } : {}) })}`;
}

/** The count over the title: how many businesses are published, in the chosen place if any. */
export function HomeHeroCount({
  total,
  place,
  t,
}: {
  total: number | null | undefined;
  place: string;
  t: Translate;
}) {
  if (!total || !Number.isInteger(total) || total < 1) return null;
  return (
    <span className={styles.count}>
      <span aria-hidden="true" className={styles.countDot} />
      {place
        ? t("{count} {count|djelatnost|djelatnosti} u mjestu {place}", { count: total, place })
        : t("{count} {count|djelatnost|djelatnosti} na AhiBizzu", { count: total })}
    </span>
  );
}

/**
 * The wide web hero (canvas Početna, 2026-12-01): a soft accent field with the title, the search
 * with its place chip and the frequent searches; beside it, when there is one, a free slot today
 * or a featured business. Without that card the field takes the whole width.
 */
export function HomeWebHero({
  title,
  place,
  placeField,
  searchAction,
  count,
  aside,
  t,
}: {
  title: string;
  place: string;
  placeField: "mjesto" | "place";
  searchAction: "/pretraga";
  count?: ReactNode;
  aside?: ReactNode;
  t: Translate;
}) {
  return (
    <section className={styles.hero} aria-labelledby="home-title-web" data-design="home-hero-web">
      <div className={styles.heroMain}>
        <span className={styles.watermark} aria-hidden="true">
          <AhiLogo decorative tone="one" />
        </span>
        {count}
        <h1 id="home-title-web" className={styles.title}>
          {title.replace(/\s*\n\s*/g, " ")}
        </h1>
        <Form action={searchAction} className={styles.search} data-design="home-search-web">
          <Icon name="search" className={styles.searchIcon} />
          <label className={styles.searchQuery}>
            <span className={styles.srOnly}>{t("Naziv ili usluga")}</span>
            <input
              type="search"
              name="q"
              placeholder={t("Restoran, frizer, automehaničar…")}
              maxLength={120}
            />
          </label>
          <label className={styles.searchPlace}>
            <Icon name="pin" />
            <span className={styles.srOnly}>{t("Grad ili mjesto")}</span>
            <input
              name={placeField}
              placeholder={t("Grad")}
              defaultValue={place}
              maxLength={100}
              autoComplete="address-level2"
            />
          </label>
          <button type="submit" className={styles.searchSubmit}>
            {t("Traži")}
          </button>
        </Form>
        <nav className={styles.popular} aria-labelledby="home-popular-web">
          <span id="home-popular-web">{t("Često traženo")}</span>
          {homePopularSearches.map((item) => (
            <Link key={item.query} href={homePopularHref(item.query, place)}>
              {t(item.label)}
            </Link>
          ))}
        </nav>
      </div>
      <div className={styles.heroAside}>{aside}</div>
    </section>
  );
}
