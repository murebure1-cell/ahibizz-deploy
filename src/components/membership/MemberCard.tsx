import { type ReactNode, useId } from "react";
import type { Translate } from "../../lib/i18n/translate";
import {
  formatMemberNumber,
  type MemberTier,
  memberCardTexts,
  memberTierNames,
} from "../../lib/member-card";
import { qrMatrix, qrPath } from "../../lib/qr";
import { AhiLogo } from "../brand/AhiLogo";
import { logoLetters, logoSymbol } from "../brand/logo-paths";
import styles from "./member-card.module.css";

/** The letters "ahibizz." without the symbol, for the back of the card. */
const wordmarkViewBox = "368 236 468 122";

function Wordmark({ tier }: { tier: MemberTier }) {
  // Business is silver throughout: only its tier name carries gold, so no mint in the letters.
  const split = tier !== "business";
  return (
    <svg className={styles.wordmark} viewBox={wordmarkViewBox} aria-hidden="true" focusable="false">
      {logoLetters.map((path, index) => (
        <path
          key={path.transform}
          transform={path.transform}
          d={path.d}
          // "ahi" and the full stop in mint, "bizz" in the card's ink: the brand's own split.
          className={split && (index < 3 || index === 7) ? styles.mint : undefined}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

/**
 * Basic: the symbol in a slanted row over the matte graphite (prototype pattern "Kosi niz": a
 * tile of 84 at a −18° slant on the 342 wide card), drawn in the card's own units.
 */
function SlantedPattern() {
  const id = useId();
  return (
    <svg
      className={styles.pattern}
      viewBox="0 0 342 216"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <pattern
          id={id}
          width="84"
          height="84"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-18)"
        >
          <g transform="translate(6 7) scale(0.2133) translate(-210 -240)">
            {logoSymbol.map((path) => (
              <path
                key={path.transform}
                transform={path.transform}
                d={path.d}
                fill="currentColor"
              />
            ))}
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

function TierName({ tier }: { tier: MemberTier }) {
  // Gold is for the word Business alone; the other names take the card's ink or mint.
  return (
    <span className={styles.tier} data-gold={tier === "business" || undefined}>
      {memberTierNames[tier]}
    </span>
  );
}

/** The two letters of a name, for the ring on the Enterprise card. */
function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toLocaleUpperCase() ?? "")
    .join("");
}

/** A QR code that opens `url`, dark on light paper with the four-module quiet zone. */
export function ProfileQr({
  url,
  label,
  className,
}: {
  url: string;
  label: string;
  className?: string;
}) {
  const matrix = qrMatrix(url);
  // Four modules of quiet zone on every side, as the standard asks.
  const box = matrix.size + 8;
  return (
    <span className={className}>
      <svg
        viewBox={`-4 -4 ${box} ${box}`}
        role="img"
        aria-label={label}
        shapeRendering="crispEdges"
        focusable="false"
      >
        <rect x="-4" y="-4" width={box} height={box} className={styles.qrPaper} />
        <path d={qrPath(matrix)} className={styles.qrInk} />
      </svg>
    </span>
  );
}

export type MemberCardProps = {
  tier: MemberTier;
  name: string;
  /** Shown only on the member's own card; the public profile and the landing leave it out. */
  memberNumber?: number;
  sinceYear: number;
  /** The back's QR code leads here: the member's public profile. */
  profileUrl?: string;
  side?: "front" | "back";
  size?: "sm" | "md" | "lg" | "fill";
  /**
   * A membership offered rather than held (the row of "Članarine"): its price under the name and
   * a condition in place of the member's name and year.
   */
  price?: string;
  condition?: string;
  /** Stands in the top corner in place of "Članska kartica", as "Tvoja članarina" does. */
  label?: ReactNode;
  /** A repeat of what the page already says: hidden from assistive technology. */
  decorative?: boolean;
  /** Showcase motion where it is asked for (the landing): the Enterprise frame turns. */
  motion?: boolean;
  /**
   * With a fine pointer, hovering the card or an ancestor marked data-card-host tilts it a little
   * while a sheen passes over it.
   */
  showcase?: boolean;
  /**
   * The light passes over the card by itself every few seconds (the owner's wish of 2026-12-09,
   * "da se presijevaju"); off with reduced motion.
   */
  shimmer?: boolean;
  t: Translate;
  className?: string;
};

/**
 * One membership card (fifth version, prototype .clanska): the logo and "Članska kartica" at the
 * top, the membership's name at the bottom with the member's name and year, or with a price and a
 * condition where memberships are chosen, and the member number at the end. Each membership has
 * its surface: Basic graphite with the symbol in a slanted row and a mint line, Startup cyan and
 * blue light, Business dark with a gold frame and "Business" in gold, Enterprise a mint frame that
 * turns. The back keeps the QR code. Everything scales with the card's width.
 */
export function MemberCard({
  tier,
  name,
  memberNumber,
  sinceYear,
  profileUrl,
  side = "front",
  size = "md",
  price,
  condition,
  label: corner,
  decorative = false,
  motion = false,
  showcase = false,
  shimmer = false,
  t,
  className,
}: MemberCardProps) {
  const label = t(memberCardTexts.label, {
    tier: memberTierNames[tier],
    name,
    year: sinceYear,
  });
  // Where Enterprise is chosen, its card carries the profile frame it brings, round the initials.
  const initials = tier === "enterprise" && price ? initialsOf(name) : "";
  return (
    <div
      className={`${styles.card}${className ? ` ${className}` : ""}`}
      data-tier={tier}
      data-size={size}
      data-showcase={showcase || undefined}
      data-shimmer={shimmer || undefined}
      role="img"
      aria-label={label}
      aria-hidden={decorative || undefined}
    >
      <div className={styles.face} data-side={side} data-turning={motion || undefined}>
        {tier === "basic" && <SlantedPattern />}
        <span className={styles.holo} aria-hidden="true" />
        {side === "front" ? (
          <span className={styles.front}>
            <span className={styles.head}>
              <AhiLogo className={styles.logo} decorative />
              {corner ?? <span className={styles.label}>{t(memberCardTexts.open)}</span>}
            </span>
            <span className={styles.foot}>
              <span className={styles.footText}>
                <span className={styles.title} data-gold={tier === "business" || undefined}>
                  {memberTierNames[tier]}
                </span>
                {price && <span className={styles.price}>{price}</span>}
                <span className={styles.condition}>
                  {condition ?? (
                    <>
                      <bdi>{name}</bdi> ·{" "}
                      <bdi>
                        {t(memberCardTexts.since)} {sinceYear}
                      </bdi>
                    </>
                  )}
                </span>
              </span>
              {initials ? (
                <span className={styles.initials} aria-hidden="true">
                  <span>{initials}</span>
                </span>
              ) : (
                memberNumber !== undefined &&
                !price && <span className={styles.number}>{formatMemberNumber(memberNumber)}</span>
              )}
            </span>
          </span>
        ) : (
          <>
            <span className={styles.backLogo}>
              <Wordmark tier={tier} />
            </span>
            <span className={styles.backTier}>
              <TierName tier={tier} />
            </span>
            {profileUrl ? (
              <ProfileQr
                className={styles.qr}
                url={profileUrl}
                label={t(memberCardTexts.qrLabel)}
              />
            ) : (
              <span className={styles.qr} aria-hidden="true" />
            )}
            <span className={styles.backText}>
              <span className={styles.backHint}>{t(memberCardTexts.backHint)}</span>
              <span className={styles.site}>ahibizz.com</span>
              <span className={styles.signature}>
                <span>{t(memberCardTexts.signature)}</span>
                <span className={styles.signatureStrip} />
              </span>
            </span>
            <span className={styles.legal}>{t(memberCardTexts.legal)}</span>
          </>
        )}
        <span className={styles.sheen} aria-hidden="true" />
      </div>
    </div>
  );
}
