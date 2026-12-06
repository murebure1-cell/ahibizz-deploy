import Link from "next/link";
import type { HomeCategory } from "../../lib/home";
import { type Translate, translator } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import home from "./home.module.css";
import styles from "./home-rows.module.css";

/** "Kategorije": the main categories as one strip of chips; "Sve kategorije" opens the list of all of them. */
export function HomeCategories({
  categories,
  allHref = "/kategorije",
  title,
  t = translator("bs"),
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
      className={`${home.container} ${home.section}`}
      aria-labelledby="home-categories-heading"
      data-design="home-categories"
    >
      <div className={home.sectionHeading}>
        <h2 id="home-categories-heading">{title ?? t("Kategorije")}</h2>
        <Link href={allHref} className={home.subtleLink}>
          {t("Sve kategorije")}
        </Link>
      </div>
      <div className={styles.chips}>
        {categories.map((category) => (
          <Link
            key={category.id}
            href={category.href}
            className={styles.chip}
            data-design="home-category"
          >
            <Icon name={category.icon ?? "shop"} />
            <span>{t(category.label)}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
