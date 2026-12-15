"use client";

import Image from "next/image";
import Link from "next/link";
import { formatMemberNumber, type MemberTier, memberTierNames } from "../../lib/member-card";
import { LogoPattern } from "../brand/LogoPattern";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { VerificationBadge } from "../VerificationBadge";
import styles from "./profile-tier-card.module.css";

/** The membership's own mark on the card (Dizajn temelj, object TIER). */
const tierIcon: Record<MemberTier, string> = {
  basic: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z",
  startup: "M12 2.5l2.4 6.6L21 12l-6.6 2.4L12 21.5l-2.4-7.1L3 12l6.6-2.9z",
  business: "M3 8l4.5 3.5L12 5l4.5 6.5L21 8l-2 11H5z",
  enterprise: "M6 3h12l4 6-10 12L2 9zM2 9h20M9 3l3 6 3-6M12 9v12",
};

/**
 * The membership card at the top of "Profil" (owner, 2026-12-14; canvas App, MOJ PROFIL): the
 * owner's logo pattern, the photo in a ring, the name, "Član od" with the member number and the
 * way to edit the profile; below, the membership and "Kartica" to the full card. Basic is in the
 * app's colours without a shine, Startup silver, Business gold, Enterprise platinum; the
 * diagonal light grows with the membership and stands still under reduced motion. The card
 * shows a membership and grants nothing. Without a membership (the administration account) the
 * lower row is left out and the card is in the app's colours.
 */
export function ProfileTierCard({
  tier,
  name,
  photo,
  initials,
  verified,
  founder,
  sinceYear,
  memberNumber,
  cardHref,
  onEdit,
}: {
  tier: MemberTier | null;
  name: string;
  photo: string | null;
  initials: string;
  verified: boolean;
  founder: boolean;
  sinceYear: number | null;
  memberNumber?: number;
  cardHref: string;
  onEdit: () => void;
}) {
  const { t } = useI18n();
  const since = [
    sinceYear !== null ? `${t("Član od")} ${sinceYear}` : null,
    memberNumber ? formatMemberNumber(memberNumber) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className={styles.card} data-tier={tier ?? "basic"} data-design="profile-tier-card">
      <LogoPattern className={styles.pattern} />
      <span className={styles.shine} aria-hidden="true" />
      <button type="button" className={styles.main} onClick={onEdit}>
        <span className={styles.ring} data-founder={founder ? "" : undefined} aria-hidden="true">
          <span className={styles.avatar}>
            {photo ? <Image src={photo} alt="" width={132} height={132} unoptimized /> : initials}
          </span>
        </span>
        <span className={styles.text}>
          <span className={styles.name}>
            <bdi>{name}</bdi>
            {verified && <VerificationBadge kind="person" />}
          </span>
          {since && <span className={styles.sub}>{since}</span>}
          <span className={styles.edit}>
            {t("Uredi profil i fotografiju")}
            <Icon name="chevron" className={styles.chevron} />
          </span>
        </span>
      </button>
      {tier && (
        <Link href={cardHref} className={styles.foot} prefetch={false}>
          <span className={styles.medal} aria-hidden="true">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
              focusable="false"
            >
              <path d={tierIcon[tier]} />
            </svg>
          </span>
          <span className={styles.tier}>
            {t("Članarina")} <span className={styles.word}>{memberTierNames[tier]}</span>
          </span>
          <span className={styles.pill}>
            {t("Kartica")}
            <Icon name="chevron" className={styles.chevron} />
          </span>
        </Link>
      )}
    </div>
  );
}
