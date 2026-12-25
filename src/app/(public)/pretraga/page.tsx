import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { CategoryMark } from "../../../components/directory/CategoryMark";
import { DirectoryResultRow } from "../../../components/directory/DirectoryResultRow";
import { DirectorySearchForm } from "../../../components/directory/DirectorySearchForm";
import styles from "../../../components/directory/public-search.module.css";
import { EmptyDirectory } from "../../../components/EmptyDirectory";
import { SaveSearchButton } from "../../../components/favorites/SavedSearches";
import homeRows from "../../../components/home/home-rows.module.css";
import { Icon } from "../../../components/Icon";
import { categoryPhoto, homeCategoryTiles } from "../../../lib/category-look";
import {
  type DirectorySearchParams,
  directorySearchSuffix,
  searchRow,
  searchRows,
} from "../../../lib/directory-navigation";
import { bosnianForm, msg } from "../../../lib/i18n/translate";
import { canonicalSavedSearch } from "../../../lib/saved-search";
import { getSearchBlockViewer } from "../../../server/account-blocks";
import {
  DirectoryAccessError,
  type DirectoryCategory,
  getPublicDirectoryService,
  type PublicDirectoryBusiness,
} from "../../../server/directory";
import { homeCounts } from "../../../server/directory/home-counts";
import { homeRowSpecs } from "../../../server/directory/home-rows";
import { publicBusinessView } from "../../../server/directory/public-view";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
import { sisterBenefitsOn } from "../../../server/sister-benefits";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Djelatnosti");
const text = (value: string | string[] | undefined, max: number) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<DirectorySearchParams>;
}) {
  await requireOpen();
  const params = await searchParams;
  const t = await getTranslator();
  const query = text(params.q, 120),
    city = text(params.mjesto, 100),
    categoryId = text(params.categoryId, 128),
    subcategoryId = text(params.subcategoryId, 128);
  const rawPage = text(params.page, 10),
    page = rawPage && /^\d{1,3}$/.test(rawPage) ? Number(rawPage) : 1;
  const featuredOnly =
    params.istaknute === "sve"
      ? "all"
      : params.istaknute === "kategorija"
        ? "category"
        : params.istaknute === "1";
  const openNow = params.otvoreno === "1";
  const sisterLed = params.sestre === "1";
  const womenOnly = params.zene === "1";
  // A home row with several sources ("?red=autoservisi"): the same categories as the row.
  const row = searchRow(params.red);
  const requestHeaders = await headers();
  // The mark on a card is public; the chip is offered to accounts that switched the options on,
  // and stays visible while the filter itself is in the address.
  const [blockViewer, sisterChip] = await Promise.all([
    getSearchBlockViewer(requestHeaders),
    sisterLed ? true : sisterBenefitsOn(requestHeaders),
  ]);
  let checkedAt: string | undefined, total: number | undefined;
  let items: PublicDirectoryBusiness[] = [],
    categories: DirectoryCategory[] = [],
    hasMore = false,
    available = false;
  let invalidFilters =
    Object.values(params).some(Array.isArray) ||
    (params.otvoreno !== undefined && !openNow) ||
    (params.sestre !== undefined && !sisterLed) ||
    (params.zene !== undefined && !womenOnly) ||
    (params.red !== undefined && !row) ||
    Boolean(rawPage && (!/^\d{1,3}$/.test(rawPage) || page < 1 || page > 500));
  try {
    const service = getPublicDirectoryService();
    if (service && !invalidFilters) {
      const rowSources = row
        ? await service
            .categories()
            .then(({ categories: all }) =>
              homeRowSpecs(all).find(({ key }) => key === searchRows[row]),
            )
        : undefined;
      if (row && !rowSources) invalidFilters = true;
      const [result, classification] = await Promise.all([
        service.listPublic(
          {
            q: query,
            city,
            openNow,
            ...(sisterLed ? { sisterLed } : {}),
            ...(womenOnly ? { womenOnlyService: true } : {}),
            ...(categoryId ? { categoryId } : {}),
            ...(subcategoryId ? { subcategoryId } : {}),
            page,
          },
          featuredOnly,
          blockViewer,
          rowSources
            ? {
                categoryIds: rowSources.categoryIds,
                subcategoryIds: rowSources.subcategoryIds,
                bareCategoryIds: rowSources.bareCategoryIds,
              }
            : undefined,
        ),
        service.categories(),
      ]);
      items = result.items;
      checkedAt = result.checkedAt;
      total = result.total;
      hasMore = result.hasMore;
      categories = classification.categories;
      available = true;
    }
  } catch (error) {
    if (error instanceof DirectoryAccessError && error.status === 400) invalidFilters = true;
  }
  function pageHref(next: number) {
    return `/pretraga${directorySearchSuffix({ ...params, page: String(next) }) || "?page=1"}`;
  }
  function categoryName(id: string) {
    const name = categories.find((item) => item.id === id)?.name;
    return name ? t(name) : undefined;
  }
  const sourceQuery = directorySearchSuffix(params);
  const savedQuery = canonicalSavedSearch(directorySearchSuffix({ ...params, page: undefined }));
  const activeFilters = [
    { key: "q", label: query },
    { key: "mjesto", label: city },
    { key: "categoryId", label: categoryName(categoryId) },
    { key: "subcategoryId", label: categoryName(subcategoryId) },
    { key: "otvoreno", label: openNow ? t("Otvoreno sada") : "" },
    { key: "sestre", label: sisterLed ? t("Vlasnica je sestra") : "" },
    { key: "zene", label: womenOnly ? t("Za žene") : "" },
    { key: "red", label: row === "autoservisi" ? t("Autoservisi") : "" },
    {
      key: "istaknute",
      label:
        featuredOnly === "category"
          ? t("Istaknuto u kategoriji")
          : featuredOnly
            ? t("Istaknuto")
            : "",
    },
  ] as const;
  const filtered = Boolean(
    query ||
      city ||
      categoryId ||
      subcategoryId ||
      featuredOnly ||
      openNow ||
      sisterLed ||
      womenOnly ||
      row,
  );
  // The bare address: the phone opens on the categories, as the Play app; any search, or
  // "?page=1", opens the list. From 761px the list always stands.
  const start = available && !Object.keys(params).length;
  const counts = start ? await homeCounts({ blockViewer }) : null;
  const tiles = homeCategoryTiles(
    categories
      .filter((category) => category.parentId === null)
      .map((category) => ({
        id: category.id,
        name: category.name,
        label: category.accommodation ? "Smještaj" : category.name,
        count: counts?.byCategory.get(category.id) ?? 0,
      })),
    Number.POSITIVE_INFINITY,
  ).tiles.sort((a, b) => b.count - a.count);
  const countLabel = (count: number) =>
    t(
      bosnianForm(
        count,
        msg("{count} djelatnost"),
        msg("{count} djelatnosti"),
        msg("{count} djelatnosti"),
      ),
      { count },
    );
  return (
    <main id="glavni-sadrzaj" className={styles.page} data-start={start ? "" : undefined}>
      <DirectorySearchForm
        title={t("Djelatnosti")}
        start={start ? { count: counts ? countLabel(counts.total) : null } : undefined}
        featuredOnly={featuredOnly}
        openNow={openNow}
        sisterLed={sisterLed}
        sisterChip={sisterChip}
        womenOnly={womenOnly}
        row={row}
        checkedAt={checkedAt}
        key={JSON.stringify([
          query,
          city,
          categoryId,
          subcategoryId,
          openNow,
          sisterLed,
          womenOnly,
          row,
        ])}
        query={query}
        city={city}
        categoryId={categoryId}
        subcategoryId={subcategoryId}
        categories={categories}
      />
      {start && (
        <nav className={styles.tiles} aria-label={t("Kategorije")}>
          {tiles.map(({ id, name, label, count }) => {
            const photo = categoryPhoto(label);
            return (
              <Link
                key={id}
                className={`${homeRows.tile} ${styles.tile}`}
                data-photo={photo ? "" : undefined}
                href={`/pretraga?${new URLSearchParams({ categoryId: id })}`}
              >
                {photo && <Image src={photo} alt="" fill sizes="50vw" unoptimized />}
                <span>
                  {t(name)}
                  {count > 0 && <small>{countLabel(count)}</small>}
                </span>
                {!photo && <CategoryMark name={name} />}
              </Link>
            );
          })}
          <Link className={styles.all} href="/pretraga?page=1">
            {t("Sve djelatnosti")}
            <Icon name="chevron" />
          </Link>
        </nav>
      )}
      <div className={styles.results}>
        <section aria-label={t("Rezultati pretrage")}>
          <div className={styles.resultsHeading}>
            <h2 aria-live="polite">
              {total === undefined
                ? filtered
                  ? t("Rezultati pretrage")
                  : t("Sve djelatnosti")
                : sisterLed
                  ? t(
                      bosnianForm(
                        total,
                        msg("{count} djelatnost čija je vlasnica sestra"),
                        msg("{count} djelatnosti čije su vlasnice sestre"),
                        msg("{count} djelatnosti čije su vlasnice sestre"),
                      ),
                      { count: total },
                    )
                  : countLabel(total)}
            </h2>
            <nav className={styles.viewSwitch} aria-label={t("Prikaz rezultata")}>
              <span aria-current="page">{t("Lista")}</span>
              {/* The map opens on the streets of the searched place when that place is on it. */}
              <Link
                href={city ? `/mapa?${new URLSearchParams({ grad: city })}` : "/mapa"}
                prefetch={false}
              >
                {t("Mapa")}
              </Link>
            </nav>
          </div>
          {filtered && (!invalidFilters || (available && savedQuery)) && (
            <div className={styles.resultsActions}>
              {!invalidFilters && <Link href="/pretraga">{t("Očisti pretragu")}</Link>}
              {available && savedQuery && (
                <SaveSearchButton
                  key={savedQuery}
                  filters={savedQuery}
                  label={
                    activeFilters
                      .map((item) => item.label)
                      .filter(Boolean)
                      .join(" · ")
                      .slice(0, 100) || t(msg("Pretraga djelatnosti"))
                  }
                />
              )}
            </div>
          )}
          {filtered && available && (
            <ul className={styles.activeFilters} aria-label={t("Primijenjeni filteri")}>
              {activeFilters.map(({ key, label }) => {
                if (!label) return null;
                const remaining = { ...params, page: undefined, [key]: undefined };
                if (key === "categoryId") remaining.subcategoryId = undefined;
                return (
                  <li key={key}>
                    <Link
                      href={`/pretraga${directorySearchSuffix(remaining) || "?page=1"}`}
                      aria-label={t("Ukloni filter: {label}", { label })}
                    >
                      <span>{label}</span>
                      <span aria-hidden="true">×</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {invalidFilters ? (
            <div role="alert" className={styles.unavailable}>
              <h2>{t("Provjeri filtere pretrage.")}</h2>
              <Link className="text-link" href="/pretraga">
                {t("Poništi filtere")}
              </Link>
            </div>
          ) : !available ? (
            <div role="status" className={styles.unavailable}>
              <h2>
                {t(
                  "Imenik trenutno nije dostupan. Osvježi stranicu ili pokušaj za nekoliko minuta.",
                )}
              </h2>
              <p>{t("Pokušaj ponovo kasnije.")}</p>
            </div>
          ) : items.length ? (
            <div className={styles.list}>
              {items.map((item) => (
                <DirectoryResultRow
                  key={item.id}
                  business={publicBusinessView(item, categories)}
                  searchSuffix={sourceQuery}
                  checkedAt={checkedAt}
                />
              ))}
            </div>
          ) : (
            <EmptyDirectory
              filtered={filtered}
              query={query || undefined}
              withoutOpenFilter={
                openNow && total === 0
                  ? `/pretraga${directorySearchSuffix({ ...params, otvoreno: undefined, page: undefined }) || "?page=1"}`
                  : undefined
              }
            />
          )}
          {sisterLed && available && !invalidFilters && (
            <p className={styles.markNote}>
              {t(
                "Oznaku postavlja vlasnica u postavkama djelatnosti. Nije oznaka provjere i ne dolazi s članarinom.",
              )}
            </p>
          )}
          {womenOnly && available && !invalidFilters && (
            <p className={styles.markNote}>
              {t(
                "Oznaku „Samo za žene“ postavlja vlasnik djelatnosti. Nije oznaka provjere i ne dolazi s članarinom.",
              )}
            </p>
          )}
          {available && (page > 1 || hasMore) && (
            <nav className={styles.pagination} aria-label={t("Stranice rezultata")}>
              {page > 1 && <Link href={pageHref(page - 1)}>{t("Prethodna")}</Link>}
              <span>{t("Stranica {page}", { page })}</span>
              {hasMore && <Link href={pageHref(page + 1)}>{t("Sljedeća")}</Link>}
            </nav>
          )}
        </section>
      </div>
    </main>
  );
}
