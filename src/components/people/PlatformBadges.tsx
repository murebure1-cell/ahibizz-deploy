"use client";

import type { ProfileBadges } from "../../lib/people";
import { BadgeMedal } from "../badges/BadgeMedal";
import medals from "../badges/badges.module.css";
import { useT } from "../i18n/LocaleProvider";
import styles from "./platform-badges.module.css";

// The roles as medals (board "Bedževi", 2026-12-07): the founder in gold, the administration in silver.
const crown = "M3 8l4 4 5-6 5 6 4-4-2 11H5L3 8z";
const shield = "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z";

export function PlatformBadges({
  platformFounder,
  platformAdministrator,
}: Pick<ProfileBadges, "platformFounder" | "platformAdministrator">) {
  const t = useT();
  if (!platformFounder && !platformAdministrator) return null;
  return (
    <ul className={`${styles.badges} ${medals.chips}`} aria-label={t("Uloge na AhiBizzu")}>
      {platformFounder && (
        <li className={medals.chip} data-metal="gold">
          <BadgeMedal metal="gold" icon={crown} size="sm" />
          {t("Osnivač AhiBizza")}
        </li>
      )}
      {platformAdministrator && (
        <li className={medals.chip}>
          <BadgeMedal metal="silver" icon={shield} size="sm" />
          {t("Administrator")}
        </li>
      )}
    </ul>
  );
}
