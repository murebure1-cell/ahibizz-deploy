import Link from "next/link";
import type { Translate } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import styles from "./home-rows.module.css";

/** "Pogledaj sve" as the drawn pill with an arrow, beside a web home heading. */
export function HomeSeeAll({
  href,
  t,
  strong = false,
}: {
  href: string;
  t: Translate;
  strong?: boolean;
}) {
  return (
    <Link href={href} className={styles.seeAll} data-strong={strong || undefined}>
      {t("Pogledaj sve")}
      <Icon name="arrow" aria-hidden="true" />
    </Link>
  );
}
