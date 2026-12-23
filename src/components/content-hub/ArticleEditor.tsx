"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { articleCategories, type BlogArticle, contentSearchKey } from "../../lib/content-hub";
import styles from "../admin/content-admin.module.css";
import { panel } from "../ui/Panel";
import { saveBlogArticle } from "./editor-actions";

type EditableArticle = Omit<BlogArticle, "minutes">;
function slugSuggestion(value: string) {
  return contentSearchKey(value)
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-+|-+$/g, "");
}

export function ArticleEditor({ actor, article }: { actor: string; article?: EditableArticle }) {
  const [result, action, pending] = useActionState(saveBlogArticle, { error: "" });
  const [title, setTitle] = useState(article?.title ?? "");
  const [customSlug, setCustomSlug] = useState<string | null>(article?.slug ?? null);
  const [category, setCategory] = useState<string>(article?.category ?? "vodici");
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? "");
  const [body, setBody] = useState(article?.body ?? "");
  const [published, setPublished] = useState(Boolean(article?.publishedAt));
  const [featured, setFeatured] = useState(article?.featured ?? false);

  return (
    <form action={action} className={panel.columns}>
      <div>
        <div className={panel.card}>
          <input type="hidden" name="actor" value={actor} />
          <input type="hidden" name="revision" value={article?.revision ?? 0} />
          <label className={panel.field}>
            <span>Naslov</span>
            <input
              className={panel.input}
              name="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              minLength={3}
              maxLength={125}
            />
          </label>
          <label className={panel.field}>
            <span>Sažetak</span>
            <textarea
              className={panel.input}
              name="excerpt"
              value={excerpt}
              onChange={(event) => setExcerpt(event.target.value)}
              rows={2}
              required
              minLength={10}
              maxLength={300}
            />
          </label>
          <label className={panel.field}>
            <span>Sadržaj</span>
            <textarea
              className={panel.input}
              name="body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={18}
              required
              minLength={30}
              maxLength={20000}
              placeholder="Odvoji odlomke praznim redom."
            />
          </label>
        </div>
      </div>
      <div>
        <div className={panel.card}>
          <label className={panel.field}>
            <span>Kategorija</span>
            <select
              className={panel.input}
              name="category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {Object.entries(articleCategories).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div className={panel.field}>
            <label className={panel.field}>
              <span>Oznaka u adresi članka</span>
              <input
                className={panel.input}
                name="slug"
                value={customSlug ?? slugSuggestion(title)}
                onChange={(event) => setCustomSlug(event.target.value)}
                required
                maxLength={80}
                pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                readOnly={Boolean(article)}
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby="article-slug-hint"
              />
            </label>
            <p id="article-slug-hint" className={styles.hint}>
              {article
                ? "Oznaka se poslije prvog čuvanja ne mijenja."
                : "Mala slova bez kvačica, brojevi i crtice."}
            </p>
          </div>
          <div className={panel.field}>
            <label className={panel.field}>
              <span>Slika članka</span>
              <input
                className={panel.input}
                type="file"
                name="image"
                accept="image/jpeg,image/png,image/webp"
                aria-describedby="article-image-hint"
              />
            </label>
            <p id="article-image-hint" className={styles.hint}>
              {article?.image
                ? `Ima sliku ${article.image.width} × ${article.image.height}. Nova slika je zamjenjuje.`
                : "JPG, PNG ili WebP, do 900 KB. Članak može biti i bez slike."}
            </p>
          </div>
          {article?.image && (
            <label className={styles.check}>
              <input type="checkbox" name="dropImage" />
              Ukloni sliku
            </label>
          )}
          <div>
            <label className={styles.check}>
              <input
                type="checkbox"
                name="published"
                value="yes"
                checked={published}
                onChange={(event) => setPublished(event.target.checked)}
              />
              Objavi na blogu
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
              Izdvoji na vrhu bloga
            </label>
          </div>
          {result.error && (
            <p className={panel.error} role="alert">
              {result.error}
            </p>
          )}
          <div className={styles.actions}>
            <button type="submit" className={panel.main} disabled={pending}>
              {pending ? "Čuvam…" : "Sačuvaj članak"}
            </button>
            {article?.publishedAt && (
              <Link href={`/blog/${article.slug}`} className={panel.quiet}>
                Otvori objavu
              </Link>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}
