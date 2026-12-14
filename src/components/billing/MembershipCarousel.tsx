"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { packagePrice } from "../../lib/billing-theme";
import { msg } from "../../lib/i18n/translate";
import { businessLimitText, landingEnterprise, reelsText } from "../../lib/landing";
import type { MemberTier } from "../../lib/member-card";
import { localNumber } from "../../lib/number-format";
import {
  enterpriseOffer,
  type PackageId,
  type PackageReels,
  packageBusinessLimit,
  packageFreeMonths,
  packageName,
  packageReels,
  packageUnitLimit,
  unitCeiling,
} from "../../lib/packages";
import { useI18n } from "../i18n/LocaleProvider";
import { MemberCard } from "../membership/MemberCard";
import styles from "./membership-carousel.module.css";

/**
 * How much analytics a membership shows, in the words of docs/PROIZVOD.md (section 7): Basic the
 * views of the profile and businesses for 30 days; Startup also by day and where people come
 * from; Business also comparisons, cities, hours and export.
 */
const analytics: Record<PackageId, string> = {
  basic: msg("Osnovna: pregledi za 30 dana"),
  startup: msg("Proširena: po danima i odakle ljudi dolaze"),
  business: msg("Puna: poređenja, gradovi, sati i izvoz"),
};

/** One card of the row: a membership the account may move to, its own, or Enterprise. */
export type CarouselPlan = {
  tier: PackageId | "enterprise";
  own: boolean;
  /** The action at the foot: the way to it, or back to "Moja članarina" for the own card. */
  action: ReactNode;
};

/**
 * "Članarine" (prototype screen "clanarine"): the membership cards in a row that is swiped,
 * each one shimmering, the dots under it, then what the card in the middle gives and its action
 * at the foot. The row starts on the account's own card. Nothing here charges: the actions are
 * the ones "Moja članarina" already had (MembershipScreen).
 */
export function MembershipCarousel({
  plans,
  memberName,
  memberSince,
  basicFree,
  foot,
}: {
  plans: CarouselPlan[];
  memberName: string;
  memberSince: number;
  /** The account holds Basic in its free first year: Basic's card says so. */
  basicFree: boolean;
  /** Draws the foot for the plan in the middle: its name, a line and its action. */
  foot: (plan: CarouselPlan, name: string) => ReactNode;
}) {
  const { t, locale } = useI18n();
  const row = useRef<HTMLElement>(null);
  const start = Math.max(
    0,
    plans.findIndex((plan) => plan.own),
  );
  const [current, setCurrent] = useState(start);
  // Open on the account's own card, without a slide.
  useEffect(() => {
    const slide = row.current?.children[start] as HTMLElement | undefined;
    slide?.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
  }, [start]);
  const show = (index: number) => {
    const slide = row.current?.children[index] as HTMLElement | undefined;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    slide?.scrollIntoView({
      block: "nearest",
      inline: "center",
      behavior: still ? "instant" : "smooth",
    });
    setCurrent(index);
  };
  // The card nearest the middle of the row is the one shown below.
  const scrolled = () => {
    const element = row.current;
    if (!element) return;
    const middle = element.getBoundingClientRect().left + element.clientWidth / 2;
    let nearest = 0;
    let distance = Number.POSITIVE_INFINITY;
    Array.from(element.children).forEach((child, index) => {
      const box = child.getBoundingClientRect();
      const away = Math.abs(box.left + box.width / 2 - middle);
      if (away < distance) {
        distance = away;
        nearest = index;
      }
    });
    if (nearest !== current) setCurrent(nearest);
  };
  const plan = plans[current] ?? plans[0];
  if (!plan) return null;
  const nameOf = (tier: CarouselPlan["tier"]) =>
    tier === "enterprise" ? enterpriseOffer.name : packageName(tier);
  const count = (value: number) => localNumber(locale, value);
  // What the card says under the name: the price, then the businesses or the free months.
  const cardText = (tier: CarouselPlan["tier"]) => {
    if (tier === "enterprise")
      return { price: t(landingEnterprise.price), condition: t(landingEnterprise.pill) };
    const price = packagePrice(tier);
    const free = packageFreeMonths(tier);
    if (tier === "basic" && basicFree && free > 0)
      return {
        price: t("Besplatno"),
        condition: t("prvih {count} mjeseci, zatim {price} mjesečno", {
          count: count(free),
          price,
        }),
      };
    const limit = packageBusinessLimit(tier);
    return {
      price: t("{price} mjesečno", { price }),
      condition: t(businessLimitText(limit), { count: count(limit) }),
    };
  };
  // The short values of the list, as drawn: "Do 3", "3 sedmično", "Do 3 po djelatnosti".
  const businesses = (limit: number) =>
    limit === 1 ? count(1) : t("Do {count}", { count: count(limit) });
  const reels = (each: PackageReels) =>
    each.per === "week"
      ? t("{count} sedmično", { count: count(each.count) })
      : each.count === 1
        ? t("1 svaki dan")
        : t(reelsText(each), { count: count(each.count) });
  const units = (limit: number) =>
    limit >= unitCeiling
      ? t("Bez ograničenja")
      : limit === 1
        ? t("{count} po djelatnosti", { count: count(limit) })
        : t("Do {count} po djelatnosti", { count: count(limit) });
  const details: [string, string][] =
    plan.tier === "enterprise"
      ? []
      : [
          [t("Djelatnosti"), businesses(packageBusinessLimit(plan.tier))],
          [t("Reels"), reels(packageReels(plan.tier))],
          [t("Sobe ili vozila"), units(packageUnitLimit(plan.tier))],
          [t("Analitika"), t(analytics[plan.tier])],
        ];
  return (
    <div className={styles.carousel}>
      <section ref={row} className={styles.row} onScroll={scrolled} aria-label={t("Članarine")}>
        {plans.map((each, index) => (
          <button
            key={each.tier}
            type="button"
            className={styles.slide}
            aria-current={index === current || undefined}
            aria-label={nameOf(each.tier)}
            onClick={() => show(index)}
          >
            <MemberCard
              tier={each.tier as MemberTier}
              name={memberName}
              sinceYear={memberSince}
              {...cardText(each.tier)}
              label={
                each.own ? <span className={styles.own}>{t("Tvoja članarina")}</span> : undefined
              }
              size="fill"
              showcase
              shimmer
              decorative
              t={t}
            />
          </button>
        ))}
      </section>
      <div className={styles.dots}>
        {plans.map((each, index) => (
          <button
            key={each.tier}
            type="button"
            aria-label={nameOf(each.tier)}
            aria-current={index === current || undefined}
            onClick={() => show(index)}
          />
        ))}
      </div>
      <section className={styles.details} aria-live="polite">
        <h2 className={plan.tier === "business" ? styles.gold : undefined}>{nameOf(plan.tier)}</h2>
        {plan.tier === "enterprise" ? (
          <ul className={styles.includes}>
            <li>{t(landingEnterprise.includesLead)}</li>
            {landingEnterprise.includes.map((each) => (
              <li key={each}>
                {t(each)}
                {each === "Poseban okvir profilne slike" && (
                  <small>{t(landingEnterprise.frameNote)}</small>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <dl>
            {details.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className={styles.note}>
          {t("Članarina ne daje oznaku provjere ni Halal oznaku.")}{" "}
          {t("Ne daje ni pravo na investiciju ili dobit.")}
        </p>
      </section>
      {foot(plan, nameOf(plan.tier))}
    </div>
  );
}
