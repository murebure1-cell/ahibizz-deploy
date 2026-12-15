import Link from "next/link";
import type { HomeCategory } from "../../lib/home";
import { bosnian, type Translate } from "../../lib/i18n/translate";
import { CategoryMark } from "../directory/CategoryMark";
import { Icon } from "../Icon";
import home from "./home.module.css";
import styles from "./home-rows.module.css";

/** As drawn: five main categories fill two rows of three with "Sve kategorije" as the sixth. */
const shown = 5;

/** "Kategorije": a grid of tiles; the last one, "Sve kategorije", opens the list of all of them. */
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
  return (
    <nav
      className={`${home.container} ${styles.group}`}
      aria-labelledby="home-categories-heading"
      data-design="home-categories"
    >
      <h2 id="home-categories-heading" className={styles.groupTitle}>
        {title ?? t("Kategorije")}
      </h2>
      <div className={styles.tiles}>
        {categories.slice(0, shown).map((category) => (
          <Link
            key={category.id}
            href={category.href}
            className={styles.tile}
            data-design="home-category"
          >
            <CategoryMark name={category.label} />
            <span>{t(category.label)}</span>
          </Link>
        ))}
        <Link href={allHref} className={`${styles.tile} ${styles.tileAll}`}>
          <span className={styles.allMark} aria-hidden="true">
            <Icon name="grid" />
          </span>
          <span>{t("Sve kategorije")}</span>
        </Link>
      </div>
    </nav>
  );
}
