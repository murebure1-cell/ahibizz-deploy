"use client";

import Link from "next/link";
import {
  type ArticleCategory,
  type ArticleSummary,
  articleCategories,
} from "../../lib/content-hub";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { articleDay, topicIcons } from "./article-look";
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

/** An article as a row (as drawn): its topic's sign in a soft tile, the title, topic and time. */
export function ArticleCard({ article }: { article: ArticleSummary }) {
  const t = useT();
  return (
    <Link className={styles.row} href={`/blog/${article.slug}`}>
      <span className={styles.thumb} aria-hidden="true">
        <Icon name={topicIcons[article.category]} />
      </span>
      <span className={styles.rowText}>
        <strong dir="auto">{article.title}</strong>
        <span>
          {t(articleCategories[article.category])} · <Meta article={article} />
        </span>
      </span>
      <Icon name="chevron" className={styles.chevron} aria-hidden="true" />
    </Link>
  );
}

/** The topic's sign drawn large, in place of a picture: articles carry none. */
export function ArticleArt({ category }: { category: ArticleCategory }) {
  return (
    <span className={styles.art} aria-hidden="true">
      <Icon name={topicIcons[category]} />
    </span>
  );
}

/** The featured article as the large card at the top: a soft cover, then title and time. */
export function FeaturedArticle({ article }: { article: ArticleSummary }) {
  const t = useT();
  return (
    <Link className={styles.featured} href={`/blog/${article.slug}`}>
      <span className={styles.cover}>
        <ArticleArt category={article.category} />
        <span className={styles.label}>
          {t("Izdvojeno")} · {t(articleCategories[article.category])}
        </span>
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
