import { headers } from "next/headers";
import Link from "next/link";
import { ArticleCard, FeaturedArticle } from "../../../components/content-hub/ArticleCard";
import styles from "../../../components/content-hub/blog.module.css";
import { Icon } from "../../../components/Icon";
import { rowStyles, ScreenBar } from "../../../components/ui/Rows";
import { type ArticleCategory, articleCategories, blogPath } from "../../../lib/content-hub";
import { msg } from "../../../lib/i18n/translate";
import { AccountAccessError } from "../../../server/auth/accounts";
import { articleFilters, getContentHub } from "../../../server/content-hub";
import { getTranslator, titled } from "../../../server/i18n";
import { requireOpen } from "../../../server/opening-gate";
import { placeBack } from "../../../server/screen-back";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("AhiBizz blog", {
  description: msg("Vodiči, poslovni savjeti i novosti za AhiBizz zajednicu."),
});

/** The blog as drawn: topics as pills, the featured article as a large card, the rest as rows. */
export default async function BlogPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const [t, back] = await Promise.all([getTranslator(), placeBack()]);
  const filters = articleFilters(await searchParams);
  const service = getContentHub();
  let data: Awaited<ReturnType<NonNullable<typeof service>["publicPage"]>> | undefined;
  let signIn = false;
  try {
    data = await service?.publicPage(filters, filters.saved ? await headers() : undefined);
  } catch (error) {
    signIn = error instanceof AccountAccessError && [401, 403].includes(error.status);
  }
  const categories = Object.entries(articleCategories) as [ArticleCategory, string][];
  const visibleArticles =
    data?.articles.filter((article) => article.slug !== data.featured?.slug) ?? [];
  const onlyFeatured = data?.featured && !visibleArticles.length && !data.more;
  const searching = Boolean(filters.q);

  const heading = filters.saved
    ? t("Sačuvani članci")
    : filters.q
      ? t("Rezultati pretrage")
      : filters.category
        ? t(articleCategories[filters.category])
        : t("Najnoviji članci");
  const featured = data?.featured && !searching ? data.featured : null;

  // As drawn (OtkrivanjeApp "blog", 2026-12-14): the bar, the search field, topics as chips, the
  // list's name over the featured article as a large card, then the rest as rows of one card.
  return (
    <main id="glavni-sadrzaj" className={`${rowStyles.screen} ${styles.page}`}>
      <ScreenBar title={t("Blog")} backHref={back.href} backLabel={t(back.label)} />
      <search>
        <form action="/blog" className={styles.search}>
          <Icon name="search" aria-hidden="true" />
          <input
            type="search"
            name="q"
            maxLength={100}
            aria-label={t("Pretraži članke")}
            placeholder={t("Npr. termin ili oglas")}
            defaultValue={filters.q}
          />
          {filters.category && <input type="hidden" name="tema" value={filters.category} />}
          {filters.saved && <input type="hidden" name="sacuvano" value="1" />}
          <button type="submit" className={styles.srOnly}>
            {t("Traži")}
          </button>
        </form>
      </search>
      <nav className={styles.pills} aria-label={t("Teme bloga")}>
        <Link
          href={blogPath()}
          aria-current={!filters.category && !filters.saved && !filters.q ? "page" : undefined}
        >
          {t("Sve teme")}
        </Link>
        {categories.map(([category, label]) => (
          <Link
            key={category}
            href={blogPath({ category })}
            aria-current={filters.category === category && !filters.saved ? "page" : undefined}
          >
            {t(label)}
          </Link>
        ))}
        <Link href={blogPath({ saved: true })} aria-current={filters.saved ? "page" : undefined}>
          <Icon name="heart" aria-hidden="true" /> {t("Sačuvani članci")}
        </Link>
      </nav>
      {onlyFeatured && featured && (
        <section aria-label={heading} className={styles.section}>
          <h2>{heading}</h2>
          <FeaturedArticle article={featured} />
        </section>
      )}
      {!onlyFeatured && (
        <section aria-labelledby="blog-results" className={styles.section}>
          <h2 id="blog-results">{heading}</h2>
          {featured && <FeaturedArticle article={featured} />}
          {signIn ? (
            <p className={styles.note}>
              {t("Sačuvani članci pripadaju tvom nalogu.")}{" "}
              <Link href="/prijava?nastavi=%2Fblog%3Fsacuvano%3D1">{t("Prijavi se")}</Link>
            </p>
          ) : !data ? (
            <p role="status" className={styles.note}>
              {t("Članci trenutno nisu dostupni. Pokušaj ponovo kasnije.")}
            </p>
          ) : !visibleArticles.length ? (
            <p className={styles.note}>
              {filters.saved && !filters.q
                ? t("Još nema sačuvanih članaka.")
                : t("Nema članaka za ovaj izbor.")}
            </p>
          ) : (
            <div className={styles.rows}>
              {visibleArticles.map((article) => (
                <ArticleCard key={article.slug} article={article} />
              ))}
            </div>
          )}
          {data && (filters.page > 1 || data.more) && (
            <nav className={styles.pager} aria-label={t("Stranice članaka")}>
              {filters.page > 1 && (
                <Link href={blogPath({ ...filters, page: filters.page - 1 })}>
                  {t("Prethodna")}
                </Link>
              )}
              <span>{filters.page}</span>
              {data.more && (
                <Link href={blogPath({ ...filters, page: filters.page + 1 })}>{t("Sljedeća")}</Link>
              )}
            </nav>
          )}
        </section>
      )}
    </main>
  );
}
