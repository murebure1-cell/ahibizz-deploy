import Image from "next/image";
import Link from "next/link";
import { CategoryMark } from "../../../components/directory/CategoryMark";
import { Icon } from "../../../components/Icon";
import { rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { categoryPhoto } from "../../../lib/category-look";
import { homePlacePath } from "../../../lib/front-page";
import { homePlace } from "../../../lib/home";
import { getPublicDirectoryService } from "../../../server/directory";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
import styles from "./kategorije.module.css";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Kategorije");

const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/**
 * "Kategorije" as in the Play app: a search over the categories, then one list of the main ones,
 * each its photograph, name and first three subcategories. A row with subcategories opens them on
 * its own screen (?kategorija=), first "Sve u kategoriji", then each subcategory, each a search; a
 * row without subcategories is the search at once.
 */
export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{
    mjesto?: string | string[];
    kategorija?: string | string[];
    trazi?: string | string[];
  }>;
}) {
  await requireOpen();
  const [query, t] = await Promise.all([searchParams, getTranslator()]);
  const place = homePlace(query.mjesto);
  const categories =
    (await getPublicDirectoryService()
      ?.categories()
      .then(
        (value) => value.categories,
        () => null,
      )) ?? [];
  const search = (filter: Record<string, string>) =>
    `/pretraga?${new URLSearchParams({ ...filter, ...(place ? { mjesto: place } : {}) })}`;
  const here = (filter: Record<string, string>) => {
    const params = new URLSearchParams({ ...filter, ...(place ? { mjesto: place } : {}) });
    return `/kategorije${params.size ? `?${params}` : ""}`;
  };
  const subsOf = (id: string) => categories.filter((sub) => sub.parentId === id);
  const chosen = categories.find(
    (category) => category.parentId === null && category.id === one(query.kategorija),
  );
  if (chosen) {
    return (
      <main id="glavni-sadrzaj" className={styles.page}>
        <ScreenBar title={t(chosen.name)} backHref={here({})} backLabel={t("Kategorije")} />
        <div className={rowStyles.group}>
          <div className={rowStyles.card}>
            <Link className={rowStyles.row} href={search({ categoryId: chosen.id })}>
              <Icon name="grid" className={rowStyles.icon} />
              <span className={rowStyles.text}>
                <span className={rowStyles.title}>{t("Sve u kategoriji")}</span>
              </span>
              <Icon name="chevron" className={rowStyles.chevron} />
            </Link>
            {subsOf(chosen.id).map((sub) => (
              <Link
                key={sub.id}
                className={rowStyles.row}
                href={search({ categoryId: chosen.id, subcategoryId: sub.id })}
                prefetch={false}
              >
                <span className={rowStyles.text}>
                  <span className={rowStyles.title}>{t(sub.name)}</span>
                </span>
                <Icon name="chevron" className={rowStyles.chevron} />
              </Link>
            ))}
          </div>
        </div>
      </main>
    );
  }
  const needle = one(query.trazi).trim().slice(0, 60).toLocaleLowerCase("bs");
  const matches = (name: string) => t(name).toLocaleLowerCase("bs").includes(needle);
  const mains = categories.filter(
    (category) =>
      category.parentId === null &&
      (!needle || matches(category.name) || subsOf(category.id).some((sub) => matches(sub.name))),
  );
  return (
    <main id="glavni-sadrzaj" className={styles.page}>
      <ScreenBar title={t("Kategorije")} backHref={homePlacePath(place)} backLabel={t("Početna")} />
      <form action="/kategorije" method="get" className={styles.search}>
        {place && <input type="hidden" name="mjesto" value={place} />}
        <Icon name="search" aria-hidden="true" />
        <input
          type="search"
          name="trazi"
          defaultValue={one(query.trazi)}
          maxLength={60}
          placeholder={t("Traži kategoriju")}
          aria-label={t("Traži kategoriju")}
        />
      </form>
      {!categories.length && (
        <p className={styles.empty}>
          {t("Imenik trenutno nije dostupan. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </p>
      )}
      {categories.length > 0 && !mains.length && (
        <p className={styles.empty}>{t("Nema rezultata.")}</p>
      )}
      {mains.length > 0 && (
        <ul className={`${rowStyles.card} ${styles.list}`}>
          {mains.map((category) => {
            const photo = categoryPhoto(category.accommodation ? "Smještaj" : category.name);
            const subs = subsOf(category.id);
            return (
              <li key={category.id}>
                <Link
                  className={rowStyles.row}
                  href={
                    subs.length
                      ? here({ kategorija: category.id })
                      : search({ categoryId: category.id })
                  }
                >
                  <span className={styles.photo} aria-hidden="true">
                    {photo ? (
                      <Image src={photo} alt="" fill sizes="52px" unoptimized />
                    ) : (
                      <CategoryMark name={category.name} />
                    )}
                  </span>
                  <span className={rowStyles.text}>
                    <span className={`${rowStyles.title} ${styles.name}`}>{t(category.name)}</span>
                    {subs.length > 0 && (
                      <span className={`${rowStyles.sub} ${styles.subs}`}>
                        {subs
                          .slice(0, 3)
                          .map((sub) => t(sub.name))
                          .join(" · ")}
                      </span>
                    )}
                  </span>
                  <Icon name="chevron" className={rowStyles.chevron} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
