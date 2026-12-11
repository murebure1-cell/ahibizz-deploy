"use client";

import Link from "next/link";
import {
  type ArticleCategory,
  type ArticleSummary,
  articleCategories,
} from "../../lib/content-hub";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { topicIcons } from "./article-meta";
import styles from "./blog.module.css";

/** "Topic · 3 min čitanja", as under each article of the fifth version (prototype v5, Blog). */
function Meta({ article }: { article: ArticleSummary }) {
  const t = useT();
  return (
    <>
      {t(articleCategories[article.category])} ·{" "}
      {t("{count} min čitanja", { count: article.minutes })}
    </>
  );
}

/** An article as a row: its topic's tile, the title and the topic with the reading time. */
export function ArticleCard({ article }: { article: ArticleSummary }) {
  return (
    <Link className={styles.row} href={`/blog/${article.slug}`}>
      <span
        className={`${styles.thumb} ${styles.tint}`}
        data-category={article.category}
        aria-hidden="true"
      >
        <Icon name={topicIcons[article.category]} />
      </span>
      <span className={styles.rowText}>
        <strong dir="auto">{article.title}</strong>
        <span>
          <Meta article={article} />
        </span>
      </span>
    </Link>
  );
}

/**
 * The featured article at the top (prototype v5): a large picture, the title under it and the
 * topic with the reading time. Articles carry no pictures, so the topic's tint and sign stand in.
 */
export function FeaturedArticle({ article }: { article: ArticleSummary }) {
  const t = useT();
  return (
    <Link className={styles.featured} href={`/blog/${article.slug}`}>
      <span className={`${styles.featuredArt} ${styles.tint}`} data-category={article.category}>
        <Icon name={topicIcons[article.category]} aria-hidden="true" />
        <span className={styles.label}>{t("Izdvojeno")}</span>
      </span>
      <span className={styles.featuredText}>
        <strong dir="auto">{article.title}</strong>
        <span>
          <Meta article={article} />
        </span>
      </span>
    </Link>
  );
}
