import Link from "next/link";
import {
  categoryTotalText,
  type HomeWebTile,
  homeLine,
  homeWebTileCount,
  tileCountText,
} from "../../../lib/home-web";
import type { Translate } from "../../../lib/i18n/translate";
import { Icon } from "../../Icon";
import styles from "./web-home.module.css";

/**
 * "Kategorije": nine main categories with their real number of published businesses (the
 * fullest first, then the main categories in their approved order), "Još nema djelatnosti" where there is
 * none yet, and "Sve kategorije" with the real number of main categories.
 */
export function HomeWebCategories({
  tiles,
  total,
  place,
  t,
}: {
  tiles: readonly HomeWebTile[];
  total: number;
  place: string;
  t: Translate;
}) {
  const allHref = place ? `/kategorije?${new URLSearchParams({ mjesto: place })}` : "/kategorije";
  return (
    <section className={styles.section} aria-labelledby="home-web-categories">
      <div className={styles.head}>
        <h2 id="home-web-categories">{t("Kategorije")}</h2>
        <Link className={styles.headLink} href={allHref} prefetch={false}>
          {t("Sve kategorije")}
          <Icon name="arrow" />
        </Link>
      </div>
      <nav
        className={styles.tiles}
        aria-labelledby="home-web-categories"
        data-design="home-web-categories"
        data-stagger=""
      >
        {tiles.slice(0, homeWebTileCount).map((tile) => (
          <Link
            key={tile.id}
            href={tile.href}
            className={styles.tile}
            data-filled={tile.first ? undefined : ""}
            data-first={tile.first ? "" : undefined}
            prefetch={false}
          >
            <span className={styles.tileIcon} aria-hidden="true">
              <Icon name={tile.icon ?? "shop"} />
            </span>
            <span className={styles.tileText}>
              <strong>{t(tile.label)}</strong>
              <span className={styles.tileCount}>{homeLine([tileCountText(tile)], t)}</span>
            </span>
          </Link>
        ))}
        <Link href={allHref} className={`${styles.tile} ${styles.tileAll}`} prefetch={false}>
          <span className={styles.tileIcon} aria-hidden="true">
            <Icon name="grid" />
          </span>
          <span className={styles.tileText}>
            <strong>{t("Sve kategorije")}</strong>
            {total > 0 && (
              <span className={styles.tileCount}>{homeLine([categoryTotalText(total)], t)}</span>
            )}
          </span>
        </Link>
      </nav>
    </section>
  );
}
