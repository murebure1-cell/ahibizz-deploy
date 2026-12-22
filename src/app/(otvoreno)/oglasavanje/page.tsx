import Link from "next/link";
import { notFound } from "next/navigation";
import { AdvertisingPlaceMock } from "../../../components/landing/AdvertisingPlaceMock";
import styles from "../../../components/landing/advertising.module.css";
import { msg } from "../../../lib/i18n/translate";
import { localNumber } from "../../../lib/number-format";
import {
  creditsPath,
  hasReach,
  reachNames,
  type SponsoredPrices,
  type SponsoredReachPrices,
  sponsoredDays,
  sponsoredKinds,
  sponsoredLines,
  sponsoredNames,
  sponsoredReaches,
} from "../../../lib/sponsored";
import { billingConfiguration } from "../../../server/billing/config";
import { getDatabase } from "../../../server/db";
import { getLocale, getTranslator, titled } from "../../../server/i18n";
import {
  readSponsoredPrices,
  readSponsoredReachPrices,
} from "../../../server/promotions/sponsored";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Oglašavanje na AhiBizzu");

const rules = [
  msg("Uvijek nosi oznaku „Sponzorisano”."),
  msg("Ne daje oznaku provjere ni Halal oznaku."),
  msg("Sliku banera odobrava administracija prije prikaza."),
  msg("Slika banera: 1600 × 1200, do 1 MB."),
];

/**
 * "Oglašavanje na AhiBizzu" (board Baner, 2026-12-07): the four places of "Sponzorisano", their
 * prices from promotion_price (KM and credits, 1 KM = 10), targeting and rules. Open to everyone
 * and while the app is closed; there only while Ahi credits can be bought on this server, and
 * never in the Play edition (next.config.ts).
 */
export default async function AdvertisingPage() {
  if (!billingConfiguration()?.creditProducts) notFound();
  let prices: SponsoredPrices | null = null;
  let reachPrices: SponsoredReachPrices | null = null;
  try {
    const db = getDatabase();
    prices = db.configured() ? await readSponsoredPrices(db) : null;
    reachPrices = prices && (await readSponsoredReachPrices(db, prices));
  } catch {
    prices = null;
  }
  if (!prices || !reachPrices) notFound();
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const km = (credits: number) => `${localNumber(locale, credits / 10)} KM`;
  const credits = (count: number) => t("{count} kredita", { count: localNumber(locale, count) });
  const actions = (
    <div className={styles.actions}>
      <Link className="button button-primary" href={creditsPath}>
        {t("Kupi kredite")}
      </Link>
      <Link className="button" href="/pomoc#kontakt">
        {t("Pošalji upit")}
      </Link>
    </div>
  );
  const table = prices;
  const wide = reachPrices;
  const lines = sponsoredKinds.flatMap((kind) =>
    hasReach(kind)
      ? sponsoredReaches.map((reach) => ({
          key: `${kind}-${reach}`,
          name: `${t(sponsoredNames[kind])} · ${t(reachNames[reach])}`,
          prices: wide[kind][reach],
        }))
      : [{ key: kind as string, name: t(sponsoredNames[kind]), prices: table[kind] }],
  );
  const labels = {
    sponsored: t("Sponzorisano"),
    yours: t("Tvoja djelatnost"),
    kind: t("Restoran · tvoj grad"),
    nearby: t("U blizini"),
    category: t("Restorani"),
    query: t("ručak"),
    find: t("Šta tražiš?"),
  };
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <div className={styles.heroRow}>
        <section className={styles.hero}>
          <span className={styles.eyebrow}>{t("Sponzorisano")}</span>
          <h1>{t("Oglašavanje na AhiBizzu")}</h1>
          <p>{t("Pojavi se prije ostalih: na početnoj, u blizini, u kategoriji i u pretrazi.")}</p>
          {actions}
        </section>
        <div className={styles.heroMock}>
          <AdvertisingPlaceMock kind="banner" labels={labels} />
        </div>
      </div>
      <section className={styles.section}>
        <h2>{t("Četiri mjesta")}</h2>
        <p className={styles.fine}>
          {t("Ovako te vide posjetioci na telefonu. Svako mjesto nosi oznaku „Sponzorisano”.")}
        </p>
        <ul className={styles.places}>
          {sponsoredKinds.map((kind) => (
            <li key={kind} className={styles.card}>
              <AdvertisingPlaceMock kind={kind} labels={labels} />
              <strong>{t(sponsoredNames[kind])}</strong>
              <span>{t(sponsoredLines[kind])}</span>
              <small>{t("od {price} za 7 dana", { price: km(table[kind][7]) })}</small>
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.section}>
        <h2>{t("Cijene")}</h2>
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <caption className={styles.srOnly}>{t("Cijene po mjestu i trajanju")}</caption>
            <thead>
              <tr>
                <th scope="col">{t("Mjesto")}</th>
                {sponsoredDays.map((days) => (
                  <th key={days} scope="col">
                    {t("{count} dana", { count: days })}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key}>
                  <th scope="row">{line.name}</th>
                  {sponsoredDays.map((days) => (
                    <td key={days}>
                      <strong>{km(line.prices[days])}</strong> · {credits(line.prices[days])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.fine}>
          {t(
            "Plaća se Ahi kreditima, 1 KM = 10 kredita. Krediti se kupuju karticom na ahibizz.com.",
          )}
        </p>
      </section>
      <div className={styles.pair}>
        <section className={styles.card}>
          <h2>{t("Ciljanje: domet i kategorija")}</h2>
          <p>
            {t(
              "Baner i „Prvi u kategoriji” biraš za grad, državu ili cijeli svijet. „Prvi u blizini” vide oni koji su u tvom gradu. Drugih postavki ciljanja nema.",
            )}
          </p>
        </section>
        <section className={styles.card}>
          <h2>{t("Pravila")}</h2>
          <ul className={styles.rules}>
            {rules.map((rule) => (
              <li key={rule}>{t(rule)}</li>
            ))}
          </ul>
        </section>
      </div>
      <section className={styles.closing}>
        <h2>{t("Spremno za početak?")}</h2>
        {actions}
      </section>
    </main>
  );
}
