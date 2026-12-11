import { useId } from "react";
import type { Translate } from "../../lib/i18n/translate";
import {
  formatMemberNumber,
  type MemberTier,
  memberCardTexts,
  memberTierNames,
} from "../../lib/member-card";
import { qrMatrix, qrPath } from "../../lib/qr";
import { logoLetters, logoSymbol } from "../brand/logo-paths";
import styles from "./member-card.module.css";

/** The letters "ahibizz." without the symbol, as on the board's cards. */
const wordmarkViewBox = "368 236 468 122";
/** The symbol alone, for the embossed mark and the pattern. */
const symbolViewBox = "214 246 140 134";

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

function CardSymbol({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox={symbolViewBox} aria-hidden="true" focusable="false">
      {logoSymbol.map((path) => (
        <path key={path.transform} transform={path.transform} d={path.d} fill="currentColor" />
      ))}
    </svg>
  );
}

function Nfc() {
  return (
    <svg className={styles.nfcGlyph} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="6" cy="12" r="1.6" fill="currentColor" />
      <path
        d="M9.5 8.5a5 5 0 0 1 0 7M12.8 6a8.6 8.6 0 0 1 0 12M16.1 3.5a12.2 12.2 0 0 1 0 17"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Basic: the symbol pressed into the matte graphite on a tilted grid, a light and a dark copy. */
function EmbossedPattern() {
  const id = useId();
  return (
    <svg className={styles.pattern} aria-hidden="true" focusable="false">
      <defs>
        <pattern
          id={id}
          width="46"
          height="46"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-18)"
        >
          {[
            { at: "13 13", tone: styles.patternLo },
            { at: "12.4 12.4", tone: styles.patternHi },
          ].map((copy) => (
            <g
              key={copy.at}
              className={copy.tone}
              transform={`translate(${copy.at}) scale(0.15) translate(-214 -246)`}
            >
              {logoSymbol.map((path) => (
                <path
                  key={path.transform}
                  transform={path.transform}
                  d={path.d}
                  fill="currentColor"
                />
              ))}
            </g>
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Enterprise: a faint mint ring round the embossed mark with a brighter arc that turns. */
function Ring({ motion }: { motion: boolean }) {
  const id = useId();
  return (
    <svg className={styles.ring} viewBox="0 0 176.96 176.96" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="1" />
          <stop offset="0.5" stopColor="currentColor" stopOpacity="0.08" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.8" />
        </linearGradient>
      </defs>
      <circle
        className={styles.ringBase}
        cx="88.48"
        cy="88.48"
        r="84.48"
        fill="none"
        strokeWidth="1"
      />
      <g className={styles.ringArc} data-motion={motion || undefined}>
        <circle
          cx="88.48"
          cy="88.48"
          r="84.48"
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="164.5 100.9"
        />
      </g>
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

function Material({ tier, motion }: { tier: MemberTier; motion: boolean }) {
  return (
    <>
      {tier === "basic" && <EmbossedPattern />}
      {tier === "startup" && <span className={styles.edgeLine} aria-hidden="true" />}
      {tier === "business" && <span className={styles.metalLight} aria-hidden="true" />}
      {tier === "enterprise" && <span className={styles.holo} aria-hidden="true" />}
      {tier === "enterprise" && <Ring motion={motion} />}
    </>
  );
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
  /** A repeat of what the page already says: hidden from assistive technology. */
  decorative?: boolean;
  /** Showcase motion where it is asked for (the landing): the Enterprise ring turns. */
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
 * One membership card in the drawn CR80 shape (85.6 × 53.98 mm), front or back, in the material
 * of its tier: Basic matte graphite with the symbol pressed in, Startup deep graphite with a mint
 * edge, Business black brushed metal with "Business" in gold, Enterprise black carbon glass with
 * a mint sheen and a turning ring. Everything scales with the card's width.
 */
export function MemberCard({
  tier,
  name,
  memberNumber,
  sinceYear,
  profileUrl,
  side = "front",
  size = "md",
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
      <div className={styles.face} data-side={side}>
        <Material tier={tier} motion={motion && side === "front"} />
        {side === "front" ? (
          <>
            <span className={styles.logo}>
              <Wordmark tier={tier} />
            </span>
            <span className={styles.tierSpot}>
              <TierName tier={tier} />
            </span>
            <span className={styles.nfc}>
              <Nfc />
              <span>NFC</span>
            </span>
            <span className={styles.emboss} aria-hidden="true">
              <CardSymbol className={styles.embossHi} />
              <CardSymbol className={styles.embossLo} />
              <CardSymbol className={styles.embossBase} />
            </span>
            <span className={styles.holder}>
              {memberNumber !== undefined && (
                <span className={styles.number}>{formatMemberNumber(memberNumber)}</span>
              )}
              <span className={styles.name}>{name}</span>
            </span>
            <span className={styles.since}>
              <span>{t(memberCardTexts.sinceShort)}</span>
              <span className={styles.year}>{sinceYear}</span>
            </span>
          </>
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
