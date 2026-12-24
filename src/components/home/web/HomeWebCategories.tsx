import Image from "next/image";
import Link from "next/link";
import { categoryPhoto, morePhotos } from "../../../lib/category-look";
import { type HomeWebTile, homeLine, homeWebTileCount, tileCountText } from "../../../lib/home-web";
import type { Translate } from "../../../lib/i18n/translate";
import { Icon } from "../../Icon";
import { PhotoStack } from "../HomeMore";
import styles from "./web-home.module.css";

/**
 * "Kategorije": nine main categories with their real number of published businesses (the
 * fullest first, then the main categories in their approved order), "Još nema djelatnosti" where there is
 * none yet, and "Ostale kategorije" with pictures of the rest.
 */
export function HomeWebCategories({
  tiles,
  others,
  place,
  t,
}: {
  tiles: readonly HomeWebTile[];
  /** The categories without a tile here, for the pictures on "Ostale kategorije". */
  others: readonly { label: string }[];
  place: string;
  t: Translate;
}) {
  const allHref = place ? `/kategorije?${new URLSearchParams({ mjesto: place })}` : "/kategorije";
  return (
    <section className={styles.section} aria-labelledby="home-web-categories">
      <div className={styles.head}>
        <h2 id="home-web-categories">{t("Kategorije")}</h2>
      </div>
      <nav
        className={styles.tiles}
        aria-labelledby="home-web-categories"
        data-design="home-web-categories"
        data-stagger=""
      >
        {tiles.slice(0, homeWebTileCount).map((tile) => {
          const photo = categoryPhoto(tile.label);
          return (
            <Link
              key={tile.id}
              href={tile.href}
              className={styles.tile}
              data-photo={photo ? "" : undefined}
              prefetch={false}
            >
              {photo ? (
                <Image src={photo} alt="" fill sizes="20vw" unoptimized />
              ) : (
                <span className={styles.tileIcon} aria-hidden="true">
                  <Icon name={tile.icon ?? "shop"} />
                </span>
              )}
              <span className={styles.tileText}>
                <strong>{t(tile.label)}</strong>
                <span className={styles.tileCount}>{homeLine([tileCountText(tile)], t)}</span>
              </span>
            </Link>
          );
        })}
        <Link href={allHref} className={styles.tile} prefetch={false}>
          <span className={styles.tileText}>
            <strong>{t("Ostale kategorije")}</strong>
          </span>
          <PhotoStack photos={morePhotos(others)} small />
        </Link>
      </nav>
    </section>
  );
}
