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
  landingEnterprise,
  landingMemberships,
  landingPaths,
  landingSections,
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
import { MemberCard } from "../membership/MemberCard";
import shared from "./landing.module.css";
import styles from "./landing-members.module.css";
import { WebIcon } from "./web-icons";

/**
 * "Članarine" in the fifth version (prototype "Web i ulaz", clanarine): four columns, each with
 * its member card on top, the name (Business in gold), the price per month, the free months, what
 * it includes and the way in; Enterprise beside them with terms by agreement, what it includes
 * behind "Šta uključuje" and "Javi nam se" to the contact form, no price and no checkout. Prices
 * and limits come from lib/packages.ts. Charging is not switched on, so every column leads to
 * registration; a membership never grants a mark of verification or the Halal mark. The cards
 * stand still.
 */
export async function LandingMemberships({
  offered: shown,
}: {
  /** For the preview pages only: draws the block as with billing offered, or not. */
  offered?: boolean;
} = {}) {
  const [t, locale] = await Promise.all([getLandingTranslator(), getLocale()]);
  // Web billing offered (on, the app open, not the Play edition): each membership can be chosen
  // and paid, and the price says what is charged. Otherwise every column leads to registration.
  const offered = shown ?? billingOffered();
  const price = (amount: number) =>
    t("{amount} KM", {
      amount: localNumber(locale, amount, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    });
  const card = {
    name: sampleMember.name,
    memberNumber: sampleMember.memberNumber,
    sinceYear: sampleMember.sinceYear,
    size: "fill",
    decorative: true,
    motion: false,
    t,
  } as const;
  const titleId = `${landingSections.packages}-naslov`;
  return (
    <section className={shared.section} id={landingSections.packages} aria-labelledby={titleId}>
      <div className={shared.wrap}>
        <div className={shared.rowHead}>
          <div>
            <h2 id={titleId}>{t(landingMemberships.title)}</h2>
            <p>{t(offered ? chargingOfferedText : chargingNotice)}</p>
          </div>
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
              <li className={styles.column} key={id} aria-labelledby={`clanarina-${id}`}>
                <MemberCard tier={id} showcase {...card} />
                <div className={styles.head}>
                  <h3 id={`clanarina-${id}`} data-gold={id === "business" || undefined}>
                    {name}
                  </h3>
                  {chosen && (
                    <span className={shared.smallChip} data-tone="accent">
                      {t(landingMemberships.popular)}
                    </span>
                  )}
                </div>
                <p className={styles.price}>
                  {price(packageMonthlyPrice(id))}
                  {offered && ` (${eurAmount(packageMonthlyChargeEurCents(id))} €)`}{" "}
                  <small>{t(landingMemberships.perMonth)}</small>
                </p>
                <p className={styles.free}>
                  {free > 0 &&
                    t(freeThenPriceText, { count: free, price: price(packageMonthlyPrice(id)) })}
                </p>
                <ul className={styles.includes}>
                  {[
                    t(businessLimitText(limit), { count: limit }),
                    t(unitLimitText(units), { count: units }),
                    t(reelsText(reels), { count: reels.count }),
                    t(landingMemberships.messaging),
                  ].map((line) => (
                    <li key={line}>
                      <WebIcon name="check" size={18} />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                {offered ? (
                  <Link
                    className={`button ${chosen ? "button-primary" : ""} ${styles.action}`}
                    href={membershipChoicePath(id)}
                  >
                    {t(chooseText, { name })}
                  </Link>
                ) : (
                  <Link
                    className={`button ${chosen ? "button-primary" : ""} ${styles.action}`}
                    href={landingPaths.register}
                  >
                    {t(landingMemberships.action)}
                  </Link>
                )}
              </li>
            );
          })}
          <li className={styles.column} aria-labelledby="clanarina-enterprise">
            <MemberCard tier="enterprise" showcase {...card} />
            <div className={styles.head}>
              <h3 id="clanarina-enterprise">{enterpriseOffer.name}</h3>
              <span className={shared.smallChip}>{t(landingEnterprise.pill)}</span>
            </div>
            <p className={styles.price}>{t(landingEnterprise.price)}</p>
            <p className={styles.terms}>{t(landingEnterprise.text)}</p>
            <details className={styles.details}>
              <summary>
                {t(landingEnterprise.details)}
                <WebIcon name="down" />
              </summary>
              <p className={styles.detailsLead}>{t(landingEnterprise.includesLead)}</p>
              <ul className={styles.includes}>
                {landingEnterprise.includes.map((line) => (
                  <li key={line}>
                    <WebIcon name="plus" size={18} />
                    <span>{t(line)}</span>
                  </li>
                ))}
              </ul>
              <p className={styles.frameNote}>{t(landingEnterprise.frameNote)}</p>
            </details>
            <span className={styles.spacer} />
            <Link className={`button ${styles.action}`} href={enterpriseOffer.contactHref}>
              {t(landingEnterprise.action)}
            </Link>
          </li>
        </ul>
        <p className={styles.note}>
          <WebIcon name="info" />
          <span>
            {t(offered ? membershipsNoteOfferedText : landingMemberships.note)}{" "}
            <strong>{t(landingMemberships.back.title)}.</strong> {t(landingMemberships.back.text)}
          </span>
        </p>
      </div>
    </section>
  );
}
