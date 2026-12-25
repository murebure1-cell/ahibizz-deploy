import Image from "next/image";
import Link from "next/link";
import { categoryPhoto, homeCategoryTiles } from "../../lib/category-look";
import type { HomeCategory } from "../../lib/home";
import { bosnian, type Translate } from "../../lib/i18n/translate";
import { CategoryMark } from "../directory/CategoryMark";
import { PhotoStack } from "./HomeMore";
import home from "./home.module.css";
import styles from "./home-rows.module.css";

/** "Kategorije": five photographs (owner, 2026-12-24); the sixth tile, "Ostale kategorije", opens the list of all. */
export function HomeCategories({
  categories,
  allHref = "/kategorije",
  title,
  t = bosnian,
}: {
  t?: Translate;
  categories: readonly HomeCategory[];
  /** The list of categories, with the chosen place when there is one. */
  allHref?: string;
  title?: string;
}) {
  if (!categories.length) return null;
  const { tiles, more } = homeCategoryTiles(categories);
  return (
    <nav
      className={`${home.container} ${styles.group}`}
      aria-labelledby="home-categories-heading"
      data-design="home-categories"
    >
      <h2 id="home-categories-heading" className={styles.tilesTitle}>
        {title ?? t("Kategorije")}
      </h2>
      <div className={styles.tiles}>
        {tiles.map((category) => {
          const photo = categoryPhoto(category.label);
          return (
            <Link
              key={category.id}
              href={category.href}
              className={styles.tile}
              data-photo={photo ? "" : undefined}
              data-design="home-category"
            >
              {photo ? (
                <Image src={photo} alt="" fill sizes="(min-width: 700px) 17vw, 34vw" unoptimized />
              ) : (
                <CategoryMark name={category.label} />
              )}
              <span>{t(category.label)}</span>
            </Link>
          );
        })}
        <Link href={allHref} className={styles.tile}>
          <span>{t("Ostale kategorije")}</span>
          <PhotoStack photos={more} small />
        </Link>
      </div>
    </nav>
  );
}
