"use client";

import Image from "next/image";
import Link from "next/link";
import { type ArticleSummary, articleCategories } from "../../lib/content-hub";
import { useT } from "../i18n/LocaleProvider";
import { articleDay } from "./article-look";
import styles from "./blog.module.css";

function Meta({ article }: { article: ArticleSummary }) {
  const t = useT();
  const date = articleDay(article.publishedAt);
  return (
    <>
      {t("{count} min čitanja", { count: article.minutes })}
      {date && ` · ${date}`}
    </>
  );
}

/** The article's photograph; without one the quiet AhiBizz symbol, as in the Play app. */
export function ArticlePhoto({ image }: { image: ArticleSummary["image"] }) {
  return image ? (
    <Image
      className={styles.photo}
      src={image.src}
      alt=""
      width={image.width}
      height={image.height}
      unoptimized
    />
  ) : (
    <span className={styles.mark} aria-hidden="true" />
  );
}

/** An article as a row: its photograph, the topic, the title and the time. */
export function ArticleCard({ article }: { article: ArticleSummary }) {
  const t = useT();
  return (
    <Link className={styles.row} href={`/blog/${article.slug}`}>
      <span className={styles.thumb}>
        <ArticlePhoto image={article.image} />
      </span>
      <span className={styles.rowText}>
        <span className={styles.topic}>{t(articleCategories[article.category])}</span>
        <strong dir="auto">{article.title}</strong>
        <span>
          <Meta article={article} />
        </span>
      </span>
    </Link>
  );
}

/** The featured article: its photograph with the words over the dark foot. */
export function FeaturedArticle({ article }: { article: ArticleSummary }) {
  const t = useT();
  return (
    <Link className={styles.featured} href={`/blog/${article.slug}`}>
      <ArticlePhoto image={article.image} />
      <span className={styles.featuredText}>
        <span className={styles.label}>{t("Izdvojeno")}</span>
        <strong dir="auto">{article.title}</strong>
        <span>
          {t(articleCategories[article.category])} · <Meta article={article} />
        </span>
      </span>
    </Link>
  );
}
