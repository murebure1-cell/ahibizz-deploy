"use client";

import Form from "next/form";
import Link from "next/link";
import { useState } from "react";
import { homePath, homePlacePath } from "../../lib/front-page";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { homeQuickCities } from "./cities";
import styles from "./home.module.css";

/**
 * The phone home's search as in the Play app: what to find, and the city as a button at the end.
 * The button opens the cities under the field, with a field for any other place.
 */
export function HomeSearch({
  action,
  placeField,
  place,
}: {
  action: string;
  placeField: string;
  place: string;
}) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  const cities =
    place && !homeQuickCities.includes(place) ? [place, ...homeQuickCities] : homeQuickCities;
  const chip = (label: string, city: string) => (
    <Link
      key={city}
      href={homePlacePath(city)}
      scroll={false}
      className={styles.cityChip}
      aria-current={city === place ? "page" : undefined}
      onClick={() => setPicking(false)}
    >
      {label}
    </Link>
  );
  return (
    <>
      <div className={styles.container}>
        <Form action={action} className={styles.search} data-design="home-search">
          <button
            type="submit"
            className={styles.searchSubmit}
            aria-label={t("Pretraži djelatnosti")}
            data-design="home-search-submit"
          >
            <Icon name="search" />
          </button>
          <label className={styles.searchQuery}>
            <span className={styles.srOnly}>{t("Naziv ili usluga")}</span>
            <input type="search" name="q" placeholder={t("Šta tražiš?")} maxLength={120} />
          </label>
          {place && <input type="hidden" name={placeField} value={place} />}
          <button
            type="button"
            className={styles.searchPlace}
            aria-expanded={picking}
            aria-controls="home-cities"
            aria-label={`${t("Grad")}: ${place || t("Svi gradovi")}`}
            onClick={() => setPicking(!picking)}
          >
            <Icon name="pin" />
            <span dir="auto">{place || t("Svi gradovi")}</span>
          </button>
        </Form>
      </div>
      <div id="home-cities" className={styles.cityChips} hidden={!picking}>
        <nav aria-label={t("Brzi izbor grada")}>
          {chip(t("Svi gradovi"), "")}
          {cities.map((city) => chip(city, city))}
        </nav>
        <Form action={homePath} onSubmit={() => setPicking(false)}>
          <input
            className={styles.cityChip}
            name="mjesto"
            placeholder={t("Grad ili mjesto")}
            aria-label={t("Grad ili mjesto")}
            maxLength={100}
            required
            enterKeyHint="search"
            autoComplete="address-level2"
          />
        </Form>
      </div>
    </>
  );
}
