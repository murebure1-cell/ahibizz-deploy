"use client";

import Link from "next/link";
import { EmptyState, emptyStateStyles as styles } from "./EmptyState";
import { Icon } from "./Icon";
import { useT } from "./i18n/LocaleProvider";

export function EmptyDirectory({
  filtered = false,
  withoutOpenFilter,
  query,
}: {
  filtered?: boolean;
  withoutOpenFilter?: string;
  /** What was searched for, quoted in the title as drawn (board Nema rezultata). */
  query?: string;
}) {
  const t = useT();
  if (filtered && !withoutOpenFilter)
    return (
      <EmptyState
        icon="search"
        title={
          query ? t("Nema rezultata za „{query}“", { query }) : t("Nema rezultata za ovu pretragu.")
        }
        text={t("Probaj kraću riječ, drugi grad ili ukloni filter „Otvoreno sada“.")}
        action={{ href: "/kategorije", label: t("Pogledaj sve kategorije") }}
      />
    );
  return (
    <div className={styles.empty}>
      <span className={styles.icon}>
        <Icon name="shop" />
      </span>
      <h2>
        {withoutOpenFilter
          ? t("Nema rezultata za „Otvoreno sada“.")
          : t("Pripremamo prostor za prve djelatnosti.")}
      </h2>
      {!withoutOpenFilter && <p>{t("Ovdje ćeš pronaći prve objavljene profile.")}</p>}
      <Link className={styles.link} href={withoutOpenFilter ?? "/o-nama"}>
        {withoutOpenFilter ? t("Prikaži i ostale djelatnosti") : t("Upoznaj AhiBizz")}
        <Icon name="arrow" />
      </Link>
    </div>
  );
}
