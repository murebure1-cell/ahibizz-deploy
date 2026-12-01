import Link from "next/link";
import type { HomeCategoryTile } from "../../lib/home";
import type { Translate } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import styles from "./home-web.module.css";

/**
 * Under the wide hero: the seven fullest main categories with their real number of published
 * businesses, then "Sve kategorije". Without counts the strip is left out.
 */
export function HomeCategoryTiles({
  tiles,
  allHref,
  t,
}: {
  tiles: readonly HomeCategoryTile[];
  allHref: string;
  t: Translate;
}) {
  if (!tiles.length) return null;
  return (
    <nav className={styles.tiles} aria-label={t("Kategorije")} data-design="home-category-tiles">
      {tiles.map((tile) => (
        <Link key={tile.id} href={tile.href} className={styles.tile}>
          <span className={styles.tileIcon}>
            <Icon name={tile.icon ?? "shop"} />
          </span>
          <span className={styles.tileText}>
            <strong>{t(tile.label)}</strong>
            <span>
              {tile.count} {t("{count|djelatnost|djelatnosti}", { count: tile.count })}
            </span>
          </span>
        </Link>
      ))}
      <Link href={allHref} className={`${styles.tile} ${styles.tileAll}`}>
        <span className={styles.tileIcon}>
          <Icon name="grid" />
        </span>
        <strong>{t("Sve kategorije")}</strong>
      </Link>
    </nav>
  );
}
