import Image from "next/image";
import Link from "next/link";
import { CategoryMark } from "../../../components/directory/CategoryMark";
import homeRows from "../../../components/home/home-rows.module.css";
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
 * "Kategorije" as drawn (DodatnoApp, 2026-12-16): a search over the categories and the main
 * categories as tiles, two to a row, each its photograph as on the home (owner, 2026-12-24). A
 * tile with subcategories opens them on its own screen (?kategorija=), first "Sve u kategoriji",
 * then each subcategory, each a search; a tile without subcategories is the search at once.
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
      <ul className={styles.tiles}>
        {mains.map((category) => {
          const photo = categoryPhoto(category.accommodation ? "Smještaj" : category.name);
          return (
            <li key={category.id}>
              <Link
                className={photo ? `${homeRows.tile} ${styles.photo}` : styles.tile}
                data-photo={photo ? "" : undefined}
                href={
                  subsOf(category.id).length
                    ? here({ kategorija: category.id })
                    : search({ categoryId: category.id })
                }
              >
                {photo ? (
                  <Image
                    src={photo}
                    alt=""
                    fill
                    sizes="(min-width: 700px) 220px, 50vw"
                    unoptimized
                  />
                ) : (
                  <span className={styles.mark} aria-hidden="true">
                    <CategoryMark name={category.name} />
                  </span>
                )}
                <span className={styles.name}>{t(category.name)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
