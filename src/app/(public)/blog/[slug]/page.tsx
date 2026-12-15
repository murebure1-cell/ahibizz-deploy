import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ArticleArt, ArticleCard } from "../../../../components/content-hub/ArticleCard";
import { articleDay } from "../../../../components/content-hub/article-look";
import { BookmarkForm } from "../../../../components/content-hub/BookmarkForm";
import styles from "../../../../components/content-hub/blog.module.css";
import { ShareButton } from "../../../../components/directory/ShareButton";
import { rowStyles, ScreenBar } from "../../../../components/ui/Rows";
import { articleCategories, blogPath } from "../../../../lib/content-hub";
import { articleFilters, getContentHub } from "../../../../server/content-hub";
import { getTranslator } from "../../../../server/i18n";
import { closedToVisitor, requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
const readArticle = cache(async (slug: string) => {
  try {
    return await getContentHub()?.publicArticle(slug);
  } catch {
    return null;
  }
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  // The title is written beside the redirect of a closed app, so it names nothing then.
  const article = (await closedToVisitor()) ? null : await readArticle((await params).slug);
  return article
    ? { title: article.title, description: article.excerpt }
    : { title: (await getTranslator())("AhiBizz blog") };
}

/** An article as drawn: the bar, a soft cover, the text, then saving and more to read. */
export default async function ReadArticle({ params }: { params: Promise<{ slug: string }> }) {
  await requireOpen();
  const t = await getTranslator();
  const { slug } = await params;
  const article = await readArticle(slug);
  if (!article) notFound();
  const [favorite, others] = await Promise.all([
    getContentHub()
      ?.favorites(await headers(), slug)
      .catch(() => null),
    getContentHub()
      ?.publicPage(articleFilters({ tema: article.category }))
      .catch(() => null),
  ]);
  const more = (others?.articles ?? []).filter((item) => item.slug !== slug).slice(0, 3);
  const day = articleDay(article.publishedAt);
  // As drawn (OtkrivanjeApp "clanak", 2026-12-14): the bar with the way back and share, the topic's
  // sign on a soft cover, the topic, title and time, the text, then saving and more to read.
  return (
    <main id="glavni-sadrzaj" className={`${rowStyles.screen} ${styles.article}`}>
      <ScreenBar title={t("Članak")} backHref="/blog" backLabel={t("Blog")} largeTitle={false}>
        <span className={styles.barEnd}>
          <ShareButton
            title={article.title}
            path={`/blog/${article.slug}`}
            className={styles.barShare}
            statusClassName={styles.barStatus}
          />
        </span>
      </ScreenBar>
      <div className={styles.hero}>
        <ArticleArt category={article.category} />
      </div>
      <article className={styles.body}>
        <Link href={blogPath({ category: article.category })} className={styles.pill}>
          {t(articleCategories[article.category])}
        </Link>
        <h1 dir="auto">{article.title}</h1>
        <p className={styles.meta}>
          {day && `${day} · `}
          {t("{count} min čitanja", { count: article.minutes })}
        </p>
        <p className={styles.lead} dir="auto">
          {article.excerpt}
        </p>
        <div className={styles.text} dir="auto">
          {article.body.split(/\n\s*\n/).map((paragraph, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: Plain text in a server-rendered article has no mutable child state.
            <p key={index}>{paragraph}</p>
          ))}
        </div>
        {favorite ? (
          <BookmarkForm
            key={favorite.actor + article.slug}
            actor={favorite.actor}
            slug={article.slug}
            initialSaved={favorite.saved}
          />
        ) : (
          <Link
            href={`/prijava?nastavi=${encodeURIComponent(`/blog/${article.slug}`)}`}
            className={styles.inline}
          >
            {t("Prijavi se za čuvanje članka")}
          </Link>
        )}
        {more.length > 0 && (
          <section className={styles.more} aria-labelledby="article-more">
            <h2 id="article-more">{t("Pročitaj još")}</h2>
            <div className={styles.rows}>
              {more.map((item) => (
                <ArticleCard key={item.slug} article={item} />
              ))}
            </div>
          </section>
        )}
      </article>
    </main>
  );
}
