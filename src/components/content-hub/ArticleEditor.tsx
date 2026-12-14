"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { articleCategories, type BlogArticle, contentSearchKey } from "../../lib/content-hub";
import kit from "../admin/kit.module.css";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./content-hub.module.css";
import { saveBlogArticle } from "./editor-actions";

type EditableArticle = Omit<BlogArticle, "minutes">;
function slugSuggestion(value: string) {
  return contentSearchKey(value)
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-+|-+$/g, "");
}

/**
 * One article of the blog, as the side panel of Članci shows it (prototype v5
 * "sadrzaj/clanci"). Saving posts to the same server action as before; `onDirty` tells the
 * panel that something typed would be lost if it closed now.
 */
export function ArticleEditor({
  actor,
  article,
  onDirty,
}: {
  actor: string;
  article?: EditableArticle;
  onDirty?: (dirty: boolean) => void;
}) {
  const t = useT();
  const [result, action, pending] = useActionState(saveBlogArticle, { error: "" });
  const [title, setTitle] = useState(article?.title ?? "");
  const [customSlug, setCustomSlug] = useState<string | null>(article?.slug ?? null);
  const [category, setCategory] = useState<string>(article?.category ?? "vodici");
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? "");
  const [body, setBody] = useState(article?.body ?? "");
  const [published, setPublished] = useState(Boolean(article?.publishedAt));
  const [featured, setFeatured] = useState(article?.featured ?? false);
  const slug = customSlug ?? slugSuggestion(title);
  const dirty =
    title !== (article?.title ?? "") ||
    excerpt !== (article?.excerpt ?? "") ||
    body !== (article?.body ?? "") ||
    category !== (article?.category ?? "vodici") ||
    published !== Boolean(article?.publishedAt) ||
    featured !== (article?.featured ?? false) ||
    (!article && customSlug !== null);
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);

  return (
    <form action={action} className={styles.editor} id="uredi">
      <h2>{article ? article.title : t("Novi članak")}</h2>
      <input type="hidden" name="actor" value={actor} />
      <input type="hidden" name="revision" value={article?.revision ?? 0} />
      <div className={styles.fields}>
        <label className={kit.field}>
          <span className={kit.fieldLabel}>{t("Naslov")}</span>
          <input
            className={kit.input}
            name="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            minLength={3}
            maxLength={125}
          />
        </label>
        <label className={kit.field}>
          <span className={kit.fieldLabel}>{t("Oznaka za adresu članka")}</span>
          <input
            className={kit.input}
            name="slug"
            value={slug}
            onChange={(event) => setCustomSlug(event.target.value)}
            required
            maxLength={80}
            pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
            readOnly={Boolean(article)}
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            aria-describedby="clanak-adresa"
          />
          <small id="clanak-adresa">{t("Adresa: /blog/{oznaka}", { oznaka: slug || "…" })}</small>
        </label>
        <label className={kit.field}>
          <span className={kit.fieldLabel}>{t("Tema")}</span>
          <select
            className={kit.input}
            name="category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {Object.entries(articleCategories).map(([id, label]) => (
              <option key={id} value={id}>
                {t(label)}
              </option>
            ))}
          </select>
        </label>
        <label className={kit.field}>
          <span className={kit.fieldLabel}>{t("Sažetak")}</span>
          <textarea
            className={kit.input}
            name="excerpt"
            value={excerpt}
            onChange={(event) => setExcerpt(event.target.value)}
            rows={2}
            required
            minLength={10}
            maxLength={300}
            aria-describedby="clanak-sazetak"
          />
          <small id="clanak-sazetak">{t("Jedna ili dvije rečenice za listu bloga.")}</small>
        </label>
        <label className={kit.field}>
          <span className={kit.fieldLabel}>{t("Sadržaj")}</span>
          <textarea
            className={kit.input}
            name="body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={10}
            required
            minLength={30}
            maxLength={20000}
            placeholder={t("Odvoji odlomke praznim redom.")}
          />
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            name="published"
            value="yes"
            checked={published}
            onChange={(event) => setPublished(event.target.checked)}
          />
          <span>{t("Objavi na blogu")}</span>
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            name="featured"
            value="yes"
            checked={published && featured}
            disabled={!published}
            onChange={(event) => setFeatured(event.target.checked)}
          />
          <span>{t("Izdvoji na vrhu bloga")}</span>
        </label>
      </div>
      {result.error && (
        <p className={styles.error} role="alert">
          <Icon name="warning" aria-hidden="true" />
          <span>{t(result.error)}</span>
        </p>
      )}
      <div className={styles.toolRow}>
        {article?.publishedAt && (
          <Link
            href={`/blog/${article.slug}`}
            className="button"
            prefetch={false}
            target="_blank"
            rel="noopener"
          >
            <Icon name="external" />
            {t("Otvori objavu")}
          </Link>
        )}
        <button type="submit" className="button button-ink" disabled={pending} aria-busy={pending}>
          {pending ? t("Čuvam…") : t("Sačuvaj članak")}
        </button>
      </div>
    </form>
  );
}
