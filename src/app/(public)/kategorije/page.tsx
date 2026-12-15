import Link from "next/link";
import { CategoryMark } from "../../../components/directory/CategoryMark";
import { Icon } from "../../../components/Icon";
import { rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { homePlacePath } from "../../../lib/front-page";
import { homePlace } from "../../../lib/home";
import { getPublicDirectoryService } from "../../../server/directory";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
import styles from "./kategorije.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Sve kategorije");

/**
 * "Sve kategorije" of the home, as drawn (OstaloNovoApp, 2026-12-14): every main category as a
 * card, its row a search in that category and its subcategories chips under it, each a search.
 */
export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ mjesto?: string | string[] }>;
}) {
  await requireOpen();
  const [{ mjesto }, t] = await Promise.all([searchParams, getTranslator()]);
  const place = homePlace(mjesto);
  const categories =
    (await getPublicDirectoryService()
      ?.categories()
      .then(
        (value) => value.categories,
        () => null,
      )) ?? [];
  const search = (filter: Record<string, string>) =>
    `/pretraga?${new URLSearchParams({ ...filter, ...(place ? { mjesto: place } : {}) })}`;
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <ScreenBar
        title={t("Sve kategorije")}
        backHref={homePlacePath(place)}
        backLabel={t("Početna")}
      />
      {!categories.length && (
        <p className={styles.empty}>
          {t("Imenik trenutno nije dostupan. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </p>
      )}
      <ul className={styles.list}>
        {categories
          .filter((category) => category.parentId === null)
          .map((category) => (
            <li key={category.id}>
              <Link className={styles.main} href={search({ categoryId: category.id })}>
                <CategoryMark name={category.accommodation ? "Smještaj" : category.name} />
                <span>{t(category.name)}</span>
                <Icon name="chevron" className={rowStyles.chevron} />
              </Link>
              <div className={styles.subs}>
                {categories
                  .filter((sub) => sub.parentId === category.id)
                  .map((sub) => (
                    <Link
                      key={sub.id}
                      className={styles.sub}
                      href={search({ categoryId: category.id, subcategoryId: sub.id })}
                      prefetch={false}
                    >
                      {t(sub.name)}
                    </Link>
                  ))}
              </div>
            </li>
          ))}
      </ul>
    </main>
  );
}
