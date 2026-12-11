"use client";

import { type PackageId, packageName } from "../../lib/packages";
import { useI18n } from "../i18n/LocaleProvider";
import styles from "./membership-title.module.css";

const slot = "{name}";

/**
 * "Članarina Startup" in the visitor's language. In "Članarina Business" only the word Business is
 * gold (AHI-PORODICA): the sentence is translated whole and the name is set into its place.
 */
export function MembershipTitle({ pack }: { pack: PackageId }) {
  const { t } = useI18n();
  const name = packageName(pack);
  const [before, after = ""] = t("Članarina {name}", { name: slot }).split(slot);
  return (
    <>
      {before}
      <span className={pack === "business" ? styles.business : undefined}>{name}</span>
      {after}
    </>
  );
}
