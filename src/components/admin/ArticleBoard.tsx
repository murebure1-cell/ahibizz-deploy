"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { contentPaths } from "../../lib/admin-navigation";
import { type ArticleCategory, articleCategories, type BlogArticle } from "../../lib/content-hub";
import { localDate } from "../../lib/display-date";
import { ArticleEditor } from "../content-hub/ArticleEditor";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { Empty, kit, Note, Pills, SidePanel, State } from "./AdminKit";
import look from "./articles.module.css";

export type BoardArticle = {
  slug: string;
  title: string;
  category: ArticleCategory;
  featured: boolean;
  publishedAt: Date | null;
};
type Filter = "all" | "published" | "drafts";
const route = contentPaths.articles;

/**
 * Članci (prototype v5 "sadrzaj/clanci"): the blog's articles as cards, filtered on this page,
 * and the chosen one, or a new one, in the side panel. The address says which article is open,
 * as before, so a saved article reopens itself. Something typed is not lost to Escape: the panel
 * asks first.
 */
export function ArticleBoard({
  articles,
  page,
  more,
  actor,
  editing,
  open,
  missing,
  saved,
}: {
  articles: BoardArticle[];
  page: number;
  more: boolean;
  actor: string;
  editing: Omit<BlogArticle, "minutes"> | undefined;
  /** "new", a slug, or null: what the address opens in the panel. */
  open: string | null;
  missing: boolean;
  saved: boolean;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [asking, setAsking] = useState(false);
  const dirty = useRef(false);
  const keep = useRef<HTMLButtonElement>(null);
  // The question takes the focus, so Escape and Enter go on from where the eye is.
  useEffect(() => {
    if (asking) keep.current?.focus();
  }, [asking]);
  const onDirty = useCallback((value: boolean) => {
    dirty.current = value;
    if (!value) setAsking(false);
  }, []);
  const list = articles.filter((item) =>
    filter === "all" ? true : filter === "published" ? item.publishedAt : !item.publishedAt,
  );
  // Counts only when the whole list is on this page; otherwise they would say less than there is.
  const whole = page === 1 && !more;
  const count = (value: Filter) =>
    whole
      ? articles.filter((item) =>
          value === "all" ? true : value === "published" ? item.publishedAt : !item.publishedAt,
        ).length
      : null;
  const listHref = page > 1 ? `${route}?strana=${page}` : route;
  const leave = () => {
    dirty.current = false;
    setAsking(false);
    router.push(listHref, { scroll: false });
  };
  const close = () => {
    if (dirty.current) setAsking(true);
    else leave();
  };
  const date = (value: Date | null) => (value ? localDate(new Date(value), locale) : null);
  return (
    <>
      <div className={kit.toolbar}>
        <Pills
          label={t("Članci")}
          row
          value={filter}
          onChange={setFilter}
          items={[
            { id: "all" as const, label: t("Svi"), count: count("all") },
            { id: "published" as const, label: t("Objavljeni"), count: count("published") },
            { id: "drafts" as const, label: t("Nacrti"), count: count("drafts") },
          ]}
        />
        <div className={kit.toolbarEnd}>
          <Link
            className="button button-ink"
            href={`${route}?novi=1${page > 1 ? `&strana=${page}` : ""}`}
            scroll={false}
            prefetch={false}
          >
            <Icon name="plus" />
            {t("Novi članak")}
          </Link>
        </div>
      </div>
      {list.length ? (
        <ul className={look.grid}>
          {list.map((item) => (
            <li key={item.slug}>
              <Link
                className={look.card}
                href={`${route}?uredi=${item.slug}${page > 1 ? `&strana=${page}` : ""}`}
                scroll={false}
                prefetch={false}
                aria-current={open === item.slug ? "true" : undefined}
              >
                <span className={look.cover} data-category={item.category} aria-hidden="true">
                  <Icon name="book" />
                  <span>{t(articleCategories[item.category])}</span>
                </span>
                <span className={look.state}>
                  <State tone={item.publishedAt ? "ok" : undefined}>
                    {item.publishedAt ? t("Objavljen") : t("Nacrt")}
                  </State>
                </span>
                <strong>{item.title}</strong>
                <span className={look.meta}>
                  {[t(articleCategories[item.category]), date(item.publishedAt)]
                    .filter(Boolean)
                    .join(", ")}
                </span>
                {item.featured && item.publishedAt && (
                  <span className={look.featured}>{t("Izdvojen na vrhu bloga")}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          icon="book"
          title={articles.length ? t("Nema članaka s ovim izborom.") : t("Još nema članaka.")}
          text={t("Novi članak pišeš ovdje; na blogu je tek kad ga objaviš.")}
        />
      )}
      {(page > 1 || more) && (
        <nav className={kit.pager} aria-label={t("Stranice članaka")}>
          {page > 1 && (
            <Link className="button button-small" href={`${route}?strana=${page - 1}`}>
              {t("Prethodna")}
            </Link>
          )}
          {more && (
            <Link className="button button-small" href={`${route}?strana=${page + 1}`}>
              {t("Sljedeća")}
            </Link>
          )}
        </nav>
      )}
      <SidePanel
        open={open !== null}
        label={open === "new" ? t("Novi članak") : t("Članak")}
        onClose={close}
        footer={
          asking ? (
            <div className={look.asking} role="alert">
              <p>{t("Izmjene nisu sačuvane. Zatvoriti bez čuvanja?")}</p>
              <div>
                <button
                  ref={keep}
                  type="button"
                  className="button"
                  onClick={() => setAsking(false)}
                >
                  {t("Nastavi uređivanje")}
                </button>
                <button type="button" className="button button-danger" onClick={leave}>
                  {t("Zatvori bez čuvanja")}
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {saved && editing && (
          <div className={look.gap}>
            <Note tone="ok" icon="check" role="status">
              {t("Članak je sačuvan.")}
            </Note>
          </div>
        )}
        {missing ? (
          <>
            <h2>{t("Članak")}</h2>
            <div className={look.gap}>
              <Note tone="error" icon="warning" role="alert">
                {t("Odabrani članak nije pronađen.")}
              </Note>
            </div>
          </>
        ) : (
          open !== null && (
            <ArticleEditor
              key={editing ? `${editing.slug}-${editing.revision}` : "new"}
              actor={actor}
              article={editing}
              onDirty={onDirty}
            />
          )
        )}
      </SidePanel>
    </>
  );
}
