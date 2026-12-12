import Link from "next/link";
import { categoryToneClass } from "../../../components/home/category-tone";
import { Icon } from "../../../components/Icon";
import { categoryIcon, homePlace } from "../../../lib/home";
import { bosnianForm, msg } from "../../../lib/i18n/translate";
import { getDatabase } from "../../../server/db";
import { getPublicDirectoryService } from "../../../server/directory";
import { homeCounts } from "../../../server/directory/home-counts";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
import { currentReelViewer } from "../../../server/reels/viewer";
import styles from "./kategorije.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Sve kategorije");

/**
 * "Sve kategorije" (prototype v5): the way back, the big title, then every main category as a
 * tile two by two: its icon on its own colour, its name and how many published businesses it has,
 * counted as the home counts them (same place and block rule), so the number matches the search
 * the tile opens. Without the count (the read failed) the tile shows the name alone.
 */
export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ mjesto?: string | string[] }>;
}) {
  await requireOpen();
  const [{ mjesto }, t] = await Promise.all([searchParams, getTranslator()]);
  const place = homePlace(mjesto);
  const [categories, counts] = await Promise.all([
    getPublicDirectoryService()
      ?.categories()
      .then(
        (value) => value.categories,
        () => null,
      ) ?? null,
    currentReelViewer().then(
      (blockViewer) => homeCounts(getDatabase(), { place, blockViewer }),
      () => null,
    ),
  ]);
  const search = (filter: Record<string, string>) =>
    `/pretraga?${new URLSearchParams({ ...filter, ...(place ? { mjesto: place } : {}) })}`;
  const main = (categories ?? []).filter((category) => category.parentId === null);
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <Link
        className={`ui-round ${styles.back}`}
        href={place ? `/?${new URLSearchParams({ mjesto: place })}` : "/"}
        aria-label={t("Početna")}
      >
        <Icon name="chevron" data-back="" />
      </Link>
      <h1>{t("Sve kategorije")}</h1>
      {!main.length && <p className={styles.empty}>{t("Imenik trenutno nije dostupan.")}</p>}
      <ul className={styles.list}>
        {main.map((category) => {
          const count = counts ? (counts.byCategory.get(category.id) ?? 0) : null;
          return (
            <li key={category.id}>
              <Link
                className={`${styles.tile} ${categoryToneClass(category.name, category.slug)}`}
                href={search({ categoryId: category.id })}
              >
                <span className={styles.icon} aria-hidden="true">
                  <Icon name={category.accommodation ? "bed" : categoryIcon(category.name)} />
                </span>
                <strong>{t(category.name)}</strong>
                {count !== null && (
                  <small>
                    {t(
                      bosnianForm(
                        count,
                        msg("{count} djelatnost"),
                        msg("{count} djelatnosti"),
                        msg("{count} djelatnosti"),
                      ),
                      { count },
                    )}
                  </small>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
