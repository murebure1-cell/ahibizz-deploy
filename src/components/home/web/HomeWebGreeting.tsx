import Form from "next/form";
import Link from "next/link";
import { homeSearchHref, homeWebSearches } from "../../../lib/home-web";
import type { Translate } from "../../../lib/i18n/translate";
import { Icon } from "../../Icon";
import styles from "./web-home.module.css";

/**
 * "Selam, Amra. Šta ti danas treba?" with today's date, the person's city when it is known (the
 * place chosen in the address, else the city of the profile), the search and "Često traženo".
 * The date is said on the clock of Sarajevo, in Bosnian by the app's own words.
 */
export function HomeWebGreeting({
  t,
  day,
  dayIso,
  city,
  searchPlace,
  place,
  firstName,
}: {
  t: Translate;
  day: string;
  dayIso: string;
  city: string;
  searchPlace: string;
  place: string;
  firstName: string | null;
}) {
  return (
    <div className={`${styles.card} ${styles.greeting}`} data-opening-part="greeting">
      <p className={styles.eyebrow}>
        <time dateTime={dayIso}>{day}</time>
        {city && (
          <>
            {" · "}
            <bdi>{city}</bdi>
          </>
        )}
      </p>
      <h1 id="home-web-title">
        {firstName ? t("Selam, {name}.", { name: firstName }) : t("Selam.")}{" "}
        <span className={styles.greetingAsk}>{t("Šta ti danas treba?")}</span>
      </h1>
      <Form action="/pretraga" className={styles.search} data-design="home-search-web">
        <Icon name="search" />
        <label className={styles.searchQuery}>
          <span className={styles.srOnly}>{t("Naziv ili usluga")}</span>
          <input
            className={styles.searchField}
            type="search"
            name="q"
            placeholder={t("Usluga, djelatnost ili mjesto…")}
            maxLength={120}
          />
        </label>
        <label className={styles.searchPlace}>
          <Icon name="pin" />
          <span className={styles.srOnly}>{t("Grad ili mjesto")}</span>
          <input
            className={`${styles.searchField} ${styles.placeField}`}
            name="mjesto"
            placeholder={t("Grad")}
            defaultValue={searchPlace}
            maxLength={100}
            autoComplete="address-level2"
          />
        </label>
        <button type="submit" className={styles.searchSubmit}>
          {t("Traži")}
        </button>
      </Form>
      <nav className={styles.popular} aria-labelledby="home-web-popular">
        <span id="home-web-popular" className={styles.popularLabel}>
          {t("Često traženo")}
        </span>
        {homeWebSearches.map((item) => (
          <Link key={item.query} href={homeSearchHref(item.query, place)} prefetch={false}>
            {t(item.label)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
