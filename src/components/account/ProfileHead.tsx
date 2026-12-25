"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { type PackageId, packageName } from "../../lib/packages";
import { profileInitials } from "../../lib/people";
import { LogoPattern } from "../brand/LogoPattern";
import { logoSymbol } from "../brand/logo-paths";
import { useT } from "../i18n/LocaleProvider";
import { phFullCrownSimple, phFullStorefront } from "../ph-full-icons";
import { Ph } from "../ui/Panel";
import styles from "./owner-profile.module.css";

/** Diamond is the founder's alone. */
export type ProfileTier = PackageId | "diamond";
/** Null for no membership (the administration), undefined until the account has answered. */
type Held = ProfileTier | null | undefined;
const metal = (tier: Held) => (tier === null ? "basic" : tier);

const star =
  "M12 0C12.800 7 17 11.200 24 12 17 12.800 12.800 17 12 24 11.200 17 7 12.800 0 12 7 11.200 11.200 7 12 0z";

/** The mark's pattern behind the head of a profile, in the metal of the membership. */
export function ProfileBackdrop({ tier }: { tier: Held }) {
  return (
    <div className={styles.backdrop} data-tier={metal(tier)} aria-hidden="true">
      <LogoPattern className={styles.backdropPattern} />
    </div>
  );
}

/** A business card without a photograph: the same pattern, with the logo on it when there is one. */
export function BusinessPattern({ logo }: { logo: string | null }) {
  return (
    <>
      <LogoPattern className={styles.backdropPattern} />
      {logo ? (
        // biome-ignore lint/performance/noImgElement: already cut to size by the server.
        <img src={logo} alt="" className={styles.logo} />
      ) : (
        <Ph icon={phFullStorefront} size={54} className={styles.noPhoto} />
      )}
    </>
  );
}

/**
 * The head of a profile, the same on one's own page and on the one the others open (the owner's
 * word of 2026-12-25): the photo in the metal's ring, the name, the membership and quiet marks.
 * It shows a membership and grants nothing.
 */
export function ProfileHead({
  tier,
  photo,
  name,
  title,
  portrait = (face) => face,
  children,
}: {
  tier: Held;
  photo: string | null;
  name: string;
  title: ReactNode;
  /** Wraps the photo, for a link to the person's Reels. */
  portrait?: (face: ReactNode) => ReactNode;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <div className={styles.diamond} data-tier={metal(tier)}>
      {portrait(
        <div className={styles.jewel}>
          <span className={styles.avatar}>
            <i aria-hidden="true" />
            <span>
              {photo ? (
                <Image src={photo} alt="" width={204} height={204} unoptimized />
              ) : (
                profileInitials(name)
              )}
            </span>
          </span>
          {tier === "diamond" &&
            [1, 2].map((spark) => (
              <svg key={spark} viewBox="0 0 24 24" aria-hidden="true">
                <path d={star} />
              </svg>
            ))}
        </div>,
      )}
      {title}
      {tier !== null && (
        <span className={styles.prism} data-unknown={!tier || undefined}>
          {tier === "diamond" ? (
            <>
              <Ph icon={phFullCrownSimple} size={18} />
              {t("Osnivač AhiBizza")} · Diamond
            </>
          ) : (
            <>
              <svg viewBox="218 236 132 156" aria-hidden="true">
                {logoSymbol.map((path) => (
                  <path key={path.transform} transform={path.transform} d={path.d} />
                ))}
              </svg>
              {t("Članarina")} {packageName(tier ?? "basic")}
            </>
          )}
        </span>
      )}
      {children}
    </div>
  );
}
