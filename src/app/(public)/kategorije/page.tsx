import Link from "next/link";
import { CategoryMark } from "../../../components/directory/CategoryMark";
import { Icon } from "../../../components/Icon";
import { categoryIcon, homePlace } from "../../../lib/home";
import { getPublicDirectoryService } from "../../../server/directory";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
import styles from "./kategorije.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Sve kategorije");

/** "Sve kategorije" of the home: every main category with its subcategories, each a search. */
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
      <h1>{t("Sve kategorije")}</h1>
      {!categories.length && <p className={styles.empty}>{t("Imenik trenutno nije dostupan.")}</p>}
      <ul className={styles.list}>
        {categories
          .filter((category) => category.parentId === null)
          .map((category) => (
            <li key={category.id}>
              <Link className={styles.main} href={search({ categoryId: category.id })}>
                <CategoryMark name={category.accommodation ? "Smještaj" : category.name} />
                <span>{t(category.name)}</span>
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
