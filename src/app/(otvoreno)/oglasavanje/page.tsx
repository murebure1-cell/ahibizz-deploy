import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import styles from "../../../components/landing/advertising.module.css";
import shared from "../../../components/landing/landing.module.css";
import { WebIcon } from "../../../components/landing/web-icons";
import { msg } from "../../../lib/i18n/translate";
import { localNumber } from "../../../lib/number-format";
import {
  creditsPath,
  type SponsoredKind,
  type SponsoredPrices,
  sponsoredDays,
  sponsoredKinds,
  sponsoredLines,
  sponsoredNames,
} from "../../../lib/sponsored";
import { billingConfiguration } from "../../../server/billing/config";
import { getDatabase } from "../../../server/db";
import { getLocale, getTranslator, titled } from "../../../server/i18n";
import { readSponsoredPrices } from "../../../server/promotions/sponsored";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Oglašavanje na AhiBizzu");

const rules = [
  msg("Uvijek nosi oznaku „Sponzorisano”."),
  msg("Ne daje oznaku provjere ni Halal oznaku."),
  msg("Sliku banera odobrava administracija prije prikaza."),
  msg("Slika banera: 1600 × 1200, do 1 MB."),
];

type Block = CSSProperties & { lit?: boolean };

/**
 * Each place as blocks on a phone's screen (prototype crtezMjesta): the highlighted block is the
 * sponsored one, with its "Sponzorisano" mark; where the mark sits is part of the drawing.
 */
const drawings: Record<SponsoredKind, { blocks: Block[]; mark: CSSProperties }> = {
  banner: {
    blocks: [
      { insetBlockStart: 12, insetInline: 12, height: 58, lit: true },
      { insetBlockStart: 82, insetInline: 12, height: 18 },
      { insetBlockStart: 108, insetInlineStart: 12, width: "60%", height: 18 },
    ],
    mark: { top: 20, insetInlineStart: 20 },
  },
  nearby: {
    blocks: [
      { insetBlockStart: 12, insetInline: 12, height: 34, lit: true },
      { insetBlockStart: 54, insetInline: 12, height: 34 },
      { insetBlockStart: 96, insetInline: 12, height: 34 },
    ],
    mark: { top: 21, insetInlineEnd: 20 },
  },
  category: {
    blocks: [
      { insetBlockStart: 12, insetInlineStart: 12, width: 48, height: 18, borderRadius: 9 },
      { insetBlockStart: 12, insetInlineStart: 68, width: 48, height: 18, borderRadius: 9 },
      { insetBlockStart: 40, insetInline: 12, height: 44, lit: true },
      { insetBlockStart: 92, insetInline: 12, height: 36 },
    ],
    mark: { top: 54, insetInlineEnd: 20 },
  },
  home: {
    blocks: [
      { insetBlockStart: 12, insetInline: 12, height: 22, borderRadius: 11 },
      { insetBlockStart: 44, insetInline: 12, height: 40, lit: true },
      { insetBlockStart: 92, insetInline: 12, height: 36 },
    ],
    mark: { top: 56, insetInlineEnd: 20 },
  },
};

/**
 * "Oglašavanje na AhiBizzu" as the fifth version draws it (prototype "Web i ulaz",
 * oglasavanje): the four places of "Sponzorisano", their prices from promotion_price (KM and
 * credits, 1 KM = 10), targeting and rules. Open to everyone and while the app is closed; there
 * only while Ahi credits can be bought on this server, and never in the Play edition
 * (next.config.ts).
 */
export default async function AdvertisingPage() {
  if (!billingConfiguration()?.creditProducts) notFound();
  let prices: SponsoredPrices | null = null;
  try {
    const db = getDatabase();
    prices = db.configured() ? await readSponsoredPrices(db) : null;
  } catch {
    prices = null;
  }
  if (!prices) notFound();
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const km = (credits: number) => `${localNumber(locale, credits / 10)} KM`;
  const credits = (count: number) => t("{count} kredita", { count: localNumber(locale, count) });
  const actions = (
    <div className={shared.actions}>
      <Link className={`button button-primary ${shared.big} ${shared.press}`} href={creditsPath}>
        {t("Kupi kredite")}
      </Link>
      <Link className={`button ${shared.big} ${shared.press}`} href="/pomoc#kontakt">
        {t("Pošalji upit")}
      </Link>
    </div>
  );
  const table = prices;
  return (
    <main id="glavni-sadrzaj">
      <div className={`${shared.wrap} ${shared.pageTop}`}>
        <span className={shared.smallChip} data-tone="accent">
          {t("Sponzorisano")}
        </span>
        <h1>{t("Oglašavanje na AhiBizzu")}</h1>
        <p className={shared.pageLead}>
          {t("Budi prvi koga vide: na početnoj, u blizini, u kategoriji i u pretrazi.")}
        </p>
        {actions}
      </div>
      <section className={shared.section} aria-labelledby="mjesta-naslov" data-plain="">
        <div className={shared.wrap}>
          <div className={shared.rowHead}>
            <div>
              <h2 id="mjesta-naslov">{t("Četiri mjesta")}</h2>
              <p>
                {t(
                  "Ovako te vide posjetioci na telefonu. Svako mjesto nosi oznaku „Sponzorisano”.",
                )}
              </p>
            </div>
          </div>
          <ul className={`${shared.grid4} ${styles.places}`}>
            {sponsoredKinds.map((kind) => (
              <li key={kind} className={shared.panelBox}>
                <div className={styles.place} aria-hidden="true">
                  {drawings[kind].blocks.map(({ lit, ...block }, index) => (
                    <i
                      // biome-ignore lint/suspicious/noArrayIndexKey: a fixed drawing
                      key={index}
                      style={block}
                      data-lit={lit ? "" : undefined}
                    />
                  ))}
                  <b style={drawings[kind].mark}>{t("Sponzorisano")}</b>
                </div>
                <h3>{t(sponsoredNames[kind])}</h3>
                <p>{t(sponsoredLines[kind])}</p>
                <p className={styles.from}>
                  {t("od {price} za 7 dana", { price: km(table[kind][7]) })}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className={shared.section} aria-labelledby="cijene-naslov">
        <div className={shared.wrap}>
          <div className={shared.rowHead}>
            <div>
              <h2 id="cijene-naslov">{t("Cijene")}</h2>
            </div>
          </div>
          <section
            className={styles.tableWrap}
            aria-labelledby="cijene-naslov"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table scrolls by keyboard too
            tabIndex={0}
          >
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
                {sponsoredKinds.map((kind) => (
                  <tr key={kind}>
                    <th scope="row">{t(sponsoredNames[kind])}</th>
                    {sponsoredDays.map((days) => (
                      <td key={days}>
                        <strong>{km(table[kind][days])}</strong>
                        <small>{credits(table[kind][days])}</small>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <p className={shared.smallNote}>
            {t(
              "Plaća se Ahi kreditima, 1 KM = 10 kredita. Krediti se kupuju karticom na ahibizz.com.",
            )}
          </p>
        </div>
      </section>
      <section className={shared.section} aria-labelledby="ciljanje-naslov">
        <div className={`${shared.wrap} ${shared.grid2} ${styles.pair}`}>
          <div>
            <h2 className={styles.pairTitle} id="ciljanje-naslov">
              {t("Ciljanje: grad i kategorija")}
            </h2>
            <p className={styles.pairText}>
              {t("Mjesto prikaza cilja grad ili kategoriju. Drugih postavki ciljanja nema.")}
            </p>
          </div>
          <div>
            <h2 className={styles.pairTitle}>{t("Pravila")}</h2>
            <ul className={styles.rules}>
              {rules.map((rule) => (
                <li key={rule}>
                  <WebIcon name="check" />
                  <span>{t(rule)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <section className={shared.section} data-plain="" aria-labelledby="pocetak-naslov">
        <div className={`${shared.wrap} ${shared.closing}`} data-single="">
          <div className={shared.closingText}>
            <h2 id="pocetak-naslov">{t("Spremno za početak?")}</h2>
            {actions}
          </div>
        </div>
      </section>
    </main>
  );
}
