import Link from "next/link";
import type { HomeCategory } from "../../lib/home";
import { bosnian, type Translate } from "../../lib/i18n/translate";
import { Icon } from "../Icon";
import { categoryToneClass } from "./category-tone";
import styles from "./home-rows.module.css";

/**
 * The main categories as one row of pills under the search pill (prototype v5, .pilule): "Sve"
 * is this page and stands chosen, every other pill opens search with its category. The icon is
 * drawn in the category's colour, the words in the text colour.
 */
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
      className={styles.pills}
      aria-label={title ?? t("Kategorije")}
      data-design="home-categories"
    >
      <Link
        href="/pocetna"
        className={`ui-pill ${styles.pill}`}
        aria-current="page"
        data-design="home-category"
      >
        <Icon name="grid" />
        <span>{t("Sve")}</span>
      </Link>
      {categories.map((category) => (
        <Link
          key={category.id}
          href={category.href}
          className={`ui-pill ${styles.pill} ${categoryToneClass(category.label)}`}
          data-design="home-category"
          prefetch={false}
        >
          <Icon name={category.icon ?? "shop"} />
          <span>{t(category.label)}</span>
        </Link>
      ))}
      <Link href={allHref} className={`ui-pill ${styles.pill}`} prefetch={false}>
        <Icon name="more" />
        <span>{t("Sve kategorije")}</span>
      </Link>
    </nav>
  );
}
