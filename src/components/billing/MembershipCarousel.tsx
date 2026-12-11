"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { packagePrice } from "../../lib/billing-theme";
import { businessLimitText, landingEnterprise, reelsText, unitLimitText } from "../../lib/landing";
import type { MemberTier } from "../../lib/member-card";
import { localNumber } from "../../lib/number-format";
import {
  enterpriseOffer,
  type PackageId,
  packageBusinessLimit,
  packageName,
  packageReels,
  packageUnitLimit,
} from "../../lib/packages";
import { useI18n } from "../i18n/LocaleProvider";
import { MemberCard } from "../membership/MemberCard";
import styles from "./membership-carousel.module.css";

/** One card of the row: a membership the account may move to, its own, or Enterprise. */
export type CarouselPlan = {
  tier: PackageId | "enterprise";
  own: boolean;
  /** The way to it at the foot: a link, a button or nothing (the account's own). */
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
  foot,
}: {
  plans: CarouselPlan[];
  memberName: string;
  memberSince: number;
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
  const details: [string, string][] =
    plan.tier === "enterprise"
      ? [
          [t("Cijena"), t(landingEnterprise.price)],
          [t("Djelatnosti"), t("Djelatnosti bez ograničenja")],
        ]
      : [
          [t("Cijena"), t("{price} mjesečno", { price: packagePrice(plan.tier) })],
          [
            t("Djelatnosti"),
            t(businessLimitText(packageBusinessLimit(plan.tier)), {
              count: localNumber(locale, packageBusinessLimit(plan.tier)),
            }),
          ],
          [
            t("Reels"),
            t(reelsText(packageReels(plan.tier)), {
              count: localNumber(locale, packageReels(plan.tier).count),
            }),
          ],
          [
            t("Sobe ili vozila"),
            t(unitLimitText(packageUnitLimit(plan.tier)), {
              count: localNumber(locale, packageUnitLimit(plan.tier)),
            }),
          ],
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
              size="fill"
              showcase
              shimmer
              decorative
              t={t}
            />
            {each.own && <span className={styles.own}>{t("Tvoja članarina")}</span>}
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
        <dl>
          {details.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {foot(plan, nameOf(plan.tier))}
    </div>
  );
}
