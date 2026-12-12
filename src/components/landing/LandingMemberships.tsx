import Link from "next/link";
import {
  chargingOfferedText,
  chooseText,
  membershipChoicePath,
  membershipsNoteOfferedText,
} from "../../lib/billing-texts";
import { eurAmount } from "../../lib/billing-theme";
import {
  businessLimitText,
  chargingNotice,
  freeThenPriceText,
  landingCardSampleUrl,
  landingEnterprise,
  landingMemberships,
  landingPaths,
  landingSections,
  membershipInApp,
  reelsText,
  unitLimitText,
} from "../../lib/landing";
import { sampleMember } from "../../lib/member-card";
import { localNumber } from "../../lib/number-format";
import {
  enterpriseOffer,
  packageBusinessLimit,
  packageFreeMonths,
  packageIds,
  packageMonthlyChargeEurCents,
  packageMonthlyPrice,
  packageName,
  packageReels,
  packageUnitLimit,
} from "../../lib/packages";
import { billingOffered } from "../../server/billing/config";
import { getLocale } from "../../server/i18n";
import { getLandingTranslator } from "../../server/landing-content";
import { Icon } from "../Icon";
import { MemberCard } from "../membership/MemberCard";
import { CountUp } from "../ui/CountUp";
import shared from "./landing.module.css";
import styles from "./landing-members.module.css";

/**
 * "Članarine" (WebPocetna, approved 2026-12-02): one column per membership of lib/packages.ts,
 * each with its member card standing above it, then Enterprise (terms by agreement, no price and
 * no checkout), the note and the back of the card with its QR code. Prices and limits come from
 * lib/packages.ts. Charging is not switched on, so every column leads to registration; a
 * membership never grants a mark of verification or the Halal mark. The cards stand still: only
 * a fine pointer tilts one (MemberCard showcase).
 */
export async function LandingMemberships({
  offered: shown,
}: {
  /** For the preview pages only: draws the block as with billing offered, or not. */
  offered?: boolean;
} = {}) {
  const [t, locale] = await Promise.all([getLandingTranslator(), getLocale()]);
  // Web billing offered (on, the app open, not the Play edition): each membership can be chosen
  // and paid, and the price says what is charged. Otherwise the block is exactly as it was.
  const offered = shown ?? billingOffered();
  const price = (amount: number) =>
    t("{amount} KM", {
      amount: localNumber(locale, amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
  // The price counts up from zero when the cards come into view (drawn price roll); the text
  // around the number stays as the translation writes it.
  const [before, after] = t("{amount} KM", { amount: "\u0001" }).split("\u0001");
  const rollingPrice = (amount: number) => (
    <>
      {before}
      <CountUp value={amount} fraction={2} />
      {after}
    </>
  );
  const card = {
    name: sampleMember.name,
    memberNumber: sampleMember.memberNumber,
    sinceYear: sampleMember.sinceYear,
    size: "fill",
    decorative: true,
    motion: false,
    t,
  } as const;
  return (
    <section className={`${shared.band} ${styles.band}`} id={landingSections.packages}>
      <div className={`${shared.wrap} ${styles.stack}`}>
        <div className={`${shared.intro} ${styles.intro}`}>
          <h2 className={shared.title}>{t(landingMemberships.title)}</h2>
          <p className={shared.lead}>
            {t(offered ? chargingOfferedText : chargingNotice)} {t(membershipInApp)}
          </p>
        </div>
        <ul className={styles.columns}>
          {packageIds.map((id) => {
            const name = packageName(id);
            const limit = packageBusinessLimit(id);
            const reels = packageReels(id);
            const free = packageFreeMonths(id);
            const units = packageUnitLimit(id);
            const chosen = id === "startup";
            return (
              <li
                className={styles.column}
                data-chosen={chosen || undefined}
                data-card-host=""
                key={id}
              >
                <div className={styles.card}>
                  <MemberCard tier={id} showcase {...card} />
                </div>
                <div className={styles.head}>
                  <h3 className={styles.name}>
                    {id === "business" ? <span className={styles.gold}>{name}</span> : name}
                  </h3>
                  {chosen && <span className={styles.badge}>{t(landingMemberships.popular)}</span>}
                </div>
                <p className={styles.price}>
                  <span className={styles.amount}>
                    {rollingPrice(packageMonthlyPrice(id))}
                    {offered && ` (${eurAmount(packageMonthlyChargeEurCents(id))} €)`}
                  </span>
                  <span className={styles.per}>{t(landingMemberships.perMonth)}</span>
                </p>
                <p className={styles.free}>
                  {free > 0 &&
                    t(freeThenPriceText, { count: free, price: price(packageMonthlyPrice(id)) })}
                </p>
                <ul className={styles.includes}>
                  {[
                    t(businessLimitText(limit), { count: limit }),
                    t(reelsText(reels), { count: reels.count }),
                    t(unitLimitText(units), { count: units }),
                    t(landingMemberships.messaging),
                  ].map((line) => (
                    <li key={line}>
                      <Icon name="check" />
                      {line}
                    </li>
                  ))}
                </ul>
                {offered ? (
                  <Link
                    className={`button ${chosen ? "button-primary" : styles.ghost} ${styles.choose}`}
                    href={membershipChoicePath(id)}
                  >
                    {t(chooseText, { name })}
                  </Link>
                ) : (
                  <Link
                    className={`button ${chosen ? "button-primary" : styles.ghost} ${styles.choose}`}
                    href={landingPaths.register}
                  >
                    {t(landingMemberships.action)}
                  </Link>
                )}
              </li>
            );
          })}
          <li className={`${styles.column} ${styles.enterprise}`} data-card-host="">
            <span className={styles.glow} aria-hidden="true" />
            <div className={styles.card}>
              <MemberCard tier="enterprise" showcase {...card} />
            </div>
            <div className={styles.head}>
              <h3 className={styles.name}>{enterpriseOffer.name}</h3>
            </div>
            <p className={styles.amount}>{t(landingEnterprise.price)}</p>
            <p className={styles.pillRow}>
              <span className={styles.pill}>{t(landingEnterprise.pill)}</span>
            </p>
            <p className={styles.entText}>{t(landingEnterprise.text)}</p>
            <details className={styles.details}>
              <summary>
                {t(landingEnterprise.details)}
                <Icon className={styles.chevron} name="chevron" aria-hidden="true" />
              </summary>
              <div className={styles.detailsBody}>
                <p className={styles.detailsLead}>{t(landingEnterprise.includesLead)}</p>
                <ul className={styles.includes}>
                  {landingEnterprise.includes.map((line) => (
                    <li key={line}>
                      <Icon name="check" />
                      {t(line)}
                    </li>
                  ))}
                </ul>
                <p className={styles.frameNote}>{t(landingEnterprise.frameNote)}</p>
              </div>
            </details>
            <Link className={`button ${styles.choose}`} href={enterpriseOffer.contactHref}>
              {t(landingEnterprise.action)}
              <Icon name="arrow" />
            </Link>
          </li>
        </ul>
        <p className={styles.note}>
          {t(offered ? membershipsNoteOfferedText : landingMemberships.note)}
        </p>
        <div className={styles.back}>
          <div className={styles.backCard}>
            <MemberCard tier="startup" side="back" profileUrl={landingCardSampleUrl} {...card} />
          </div>
          <p className={styles.backText}>
            <strong>{t(landingMemberships.back.title)}</strong>
            {t(landingMemberships.back.text)}
          </p>
        </div>
      </div>
    </section>
  );
}
