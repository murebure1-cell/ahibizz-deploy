import type { Translate } from "../../lib/i18n/translate";
import {
  formatMemberNumber,
  type MemberTier,
  memberCardTexts,
  memberTierNames,
} from "../../lib/member-card";
import { type QrMatrix, qrMatrix, qrPath } from "../../lib/qr";
import { LogoPattern } from "../brand/LogoPattern";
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

function TierName({ tier }: { tier: MemberTier }) {
  // Gold is for the word Business alone; the other names take the card's ink or mint.
  return (
    <span className={styles.tier} data-gold={tier === "business" || undefined}>
      {memberTierNames[tier]}
    </span>
  );
}

/** The card's material: the owner's logo pattern and, above Basic, the diagonal light. */
function Material() {
  return (
    <>
      <LogoPattern className={styles.pattern} tile={64} />
      <span className={styles.shine} aria-hidden="true" />
      <span className={styles.edge} aria-hidden="true" />
    </>
  );
}

/** Every module a rounded dot three quarters of its cell, the three corner eyes rounded squares. */
function RoundedModules({ matrix: { size, dark } }: { matrix: QrMatrix }) {
  const far = size - 7;
  let dots = "";
  dark.forEach((on, index) => {
    const x = index % size;
    const y = Math.floor(index / size);
    const eye = (x < 7 && (y < 7 || y >= far)) || (x >= far && y < 7);
    // A quarter-cell square whose half-cell rounded stroke makes the dot.
    if (on && !eye) dots += `M${x + 0.375} ${y + 0.375}h.25v.25h-.25z`;
  });
  return (
    <>
      <path d={dots} className={styles.qrDots} />
      {[
        [0, 0],
        [far, 0],
        [0, far],
      ].map(([x = 0, y = 0]) => (
        <g key={`${x}-${y}`}>
          <rect x={x} y={y} width="7" height="7" rx="1.25" className={styles.qrInk} />
          <rect x={x + 1} y={y + 1} width="5" height="5" rx="0.9" className={styles.qrPaper} />
          <rect x={x + 2} y={y + 2} width="3" height="3" rx="0.6" className={styles.qrInk} />
        </g>
      ))}
    </>
  );
}

/** A QR code that opens `url`, dark on light paper with the four-module quiet zone. */
export function ProfileQr({
  url,
  label,
  className,
  rounded = false,
}: {
  url: string;
  label: string;
  className?: string;
  /** Drawn as in the Play app: rounded modules and rounded corner eyes. */
  rounded?: boolean;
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
        shapeRendering={rounded ? undefined : "crispEdges"}
        focusable="false"
      >
        <rect x="-4" y="-4" width={box} height={box} className={styles.qrPaper} />
        {rounded ? (
          <RoundedModules matrix={matrix} />
        ) : (
          <path d={qrPath(matrix)} className={styles.qrInk} />
        )}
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
  /** Kept for callers; the light now follows the membership on every card. */
  motion?: boolean;
  /**
   * With a fine pointer, hovering the card or an ancestor marked data-card-host tilts it a little
   * a little.
   */
  showcase?: boolean;
  /** The Play app's face on "Članska kartica": the membership's metal, the symbol and the name. */
  metal?: boolean;
  t: Translate;
  className?: string;
};

/**
 * One membership card in the CR80 shape (85.6 × 53.98 mm), front or back, in the material of its
 * membership as set in Dizajn temelj (2026-12-14): the owner's logo pattern on every card, Basic in
 * the app's graphite with the emerald, Startup silver, Business gold, Enterprise platinum, and a
 * diagonal light that grows with the membership and stands still under reduced motion. The card
 * shows a membership and grants nothing. Everything scales with the card's width.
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
  showcase = false,
  metal = false,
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
      data-metal={metal || undefined}
      role="img"
      aria-label={label}
      aria-hidden={decorative || undefined}
    >
      <div className={styles.face} data-side={side}>
        <Material />
        {side === "front" && metal ? (
          <>
            <CardSymbol className={styles.metalMark} />
            <span className={styles.metalTop}>
              <span>
                <CardSymbol /> AhiBizz
              </span>
              <span className={styles.metalChip}>{memberTierNames[tier]}</span>
            </span>
            <span className={styles.metalHolder}>
              <span className={styles.name}>{name}</span>
              <span>
                <span>
                  {memberNumber !== undefined &&
                    `${t(memberCardTexts.number)} · ${formatMemberNumber(memberNumber)}`}
                </span>
                <span>
                  {t(memberCardTexts.since)} {sinceYear}
                </span>
              </span>
            </span>
          </>
        ) : side === "front" ? (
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
      </div>
    </div>
  );
}
