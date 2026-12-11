"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { type ArticleCategory, articleCategories } from "../../lib/content-hub";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import type { SavedSearch } from "../../lib/saved-search";
import { EmptyState } from "../EmptyState";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Row, RowGroup } from "../ui/Rows";
import styles from "./favorites.module.css";
import { SavedBusinesses } from "./SavedBusinesses";

type SavedArticle = { slug: string; title: string; category: ArticleCategory; minutes: number };
type Loaded<T> = { items: T[]; more: boolean } | "error" | null;

async function readJson(path: string, accountId: string, signal: AbortSignal) {
  const response = await fetch(path, {
    cache: "no-store",
    signal,
    headers: { "X-AhiBizz-Account-ID": accountId },
  });
  if (!response.ok) throw new Error(`saved_${response.status}`);
  return response.json();
}

/**
 * "Sačuvano" of the fifth version (prototype v5): the kinds the app keeps as collection tiles,
 * the saved businesses as a collage of their photographs. A tile opens its collection on the same
 * address (`lista`), so the back button closes it: the businesses as big cards with a heart each,
 * the saved searches and the saved articles as rows. The app keeps no lists of its own yet, so
 * there is no "Napravi novu listu".
 */
export function SavedOverview({
  active,
  expectedAccountId,
}: {
  active: boolean;
  expectedAccountId: string;
}) {
  const t = useT();
  const pathname = usePathname();
  const open = useSearchParams().get("lista");
  const [preview, setPreview] = useState<string[]>([]);
  const [businesses, setBusinesses] = useState<number | null>(null),
    [searches, setSearches] = useState<Loaded<SavedSearch>>(null),
    [articles, setArticles] = useState<Loaded<SavedArticle>>(null);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    readJson("/api/account/saved-searches", expectedAccountId, controller.signal)
      .then((value) => {
        if (value?.accountId !== expectedAccountId || !Array.isArray(value.searches))
          throw new Error("saved_searches");
        setSearches({
          items: (value.searches as SavedSearch[]).filter(
            (item) => typeof item?.filters === "string" && typeof item?.label === "string",
          ),
          more: false,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSearches("error");
      });
    readJson("/api/account/saved-articles", expectedAccountId, controller.signal)
      .then((value) => {
        if (!Array.isArray(value?.articles)) throw new Error("saved_articles");
        setArticles({
          items: (value.articles as SavedArticle[]).filter(
            (item) =>
              typeof item?.slug === "string" &&
              typeof item?.title === "string" &&
              Object.hasOwn(articleCategories, item.category),
          ),
          more: value.more === true,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setArticles("error");
      });
    return () => controller.abort();
  }, [active, expectedAccountId]);

  if (!active) return null;
  const counted = (value: Loaded<unknown>) =>
    value && value !== "error" ? value.items.length : null;
  // Nothing saved anywhere: the drawn empty screen (board Ništa sačuvano). The businesses stay
  // mounted, hidden, so they still report their count and their photographs.
  const empty = (value: Loaded<unknown>) =>
    Boolean(value && value !== "error" && !value.items.length);
  const nothing = businesses === 0 && empty(searches) && empty(articles);
  const listHref = (name: string) => `${pathname}?odjeljak=sacuvani&lista=${name}`;
  const backHref = `${pathname}?odjeljak=sacuvani`;
  const searchCount = counted(searches),
    articleCount = counted(articles);
  // The three kinds the app keeps, as the collections of the fifth version (prototype v5,
  // Sačuvano): a tile each, the businesses with their own photographs.
  const tiles = [
    {
      name: "djelatnosti",
      title: t("Djelatnosti"),
      icon: "heart" as const,
      sub:
        businesses === null
          ? null
          : t(
              bosnianForm(
                businesses,
                msg("{count} djelatnost"),
                msg("{count} djelatnosti"),
                msg("{count} djelatnosti"),
              ),
              { count: businesses },
            ),
    },
    {
      name: "pretrage",
      title: t("Pretrage"),
      icon: "search" as const,
      sub:
        searchCount === null
          ? null
          : t(
              bosnianForm(
                searchCount,
                msg("{count} pretraga"),
                msg("{count} pretrage"),
                msg("{count} pretraga"),
              ),
              { count: searchCount },
            ),
    },
    {
      name: "clanci",
      title: t("Članci"),
      icon: "doc" as const,
      sub:
        articleCount === null
          ? null
          : t(
              bosnianForm(
                articleCount,
                msg("{count} članak"),
                msg("{count} članka"),
                msg("{count} članaka"),
              ),
              { count: articleCount },
            ) + (articles && articles !== "error" && articles.more ? "+" : ""),
    },
  ];
  const opened = tiles.find((tile) => tile.name === open);
  return (
    <>
      {nothing && !opened && (
        <EmptyState
          icon="heart"
          title={t("Ništa još nije sačuvano")}
          text={t("Dodirni srce na djelatnosti ili sačuvaj pretragu da je brzo nađeš.")}
          action={{ href: "/pretraga", label: t("Pretraži djelatnosti") }}
        />
      )}
      <div className={styles.overview} hidden={nothing || Boolean(opened)}>
        <ul className={styles.collections} data-stagger="">
          {tiles.map((tile) => (
            <li key={tile.name}>
              <Link className={styles.collection} href={listHref(tile.name)}>
                <span
                  className={styles.collage}
                  data-count={tile.name === "djelatnosti" ? preview.length : 0}
                  data-tone={tile.name}
                  aria-hidden="true"
                >
                  {tile.name === "djelatnosti" && preview.length > 0 ? (
                    preview.map((src) => (
                      <Image key={src} src={src} alt="" width={240} height={240} unoptimized />
                    ))
                  ) : (
                    <Icon name={tile.icon} />
                  )}
                </span>
                <strong>{tile.title}</strong>
                <small>{tile.sub ?? "\u00a0"}</small>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {opened && (
        <header className={styles.collectionHead}>
          <Link
            className="ui-round"
            data-look="outline"
            href={backHref}
            aria-label={t("Nazad na Sačuvano")}
          >
            <Icon name="chevron" data-back="" />
          </Link>
          <div>
            <h2>{opened.title}</h2>
            {opened.sub && <p>{opened.sub}</p>}
          </div>
        </header>
      )}
      <div hidden={open !== "djelatnosti"}>
        <SavedBusinesses
          collection
          active={active}
          expectedAccountId={expectedAccountId}
          onCount={setBusinesses}
          onPreview={setPreview}
        />
      </div>
      {open === "pretrage" && (
        <RowGroup title={t("Sačuvane pretrage")} stagger>
          {searches === "error" ? (
            <Row icon="search" title={t("Pretrage trenutno nisu dostupne.")} />
          ) : searches && searches.items.length === 0 ? (
            <Row
              icon="search"
              title={t("Sačuvane pretrage će se pojaviti ovdje.")}
              href="/pretraga"
            />
          ) : (
            searches?.items.map((item) => (
              <Row
                key={item.filters}
                icon="search"
                title={<span dir="auto">{item.label}</span>}
                href={`/pretraga${item.filters}`}
              />
            ))
          )}
          {searches && searches !== "error" && searches.items.length > 0 && (
            <Row icon="sliders" title={t("Uredi sačuvane pretrage")} href="/sacuvane-pretrage" />
          )}
        </RowGroup>
      )}
      {open === "clanci" && (
        <RowGroup title={t("Članci")} stagger>
          {articles === "error" ? (
            <Row icon="doc" title={t("Članci trenutno nisu dostupni.")} />
          ) : articles && articles.items.length === 0 ? (
            <Row icon="doc" title={t("Još nema sačuvanih članaka.")} href="/blog" />
          ) : (
            articles?.items.map((article) => (
              <Row
                key={article.slug}
                icon="doc"
                title={<span dir="auto">{article.title}</span>}
                sub={`${t(articleCategories[article.category])} · ${t("{minutes} min čitanja", {
                  minutes: article.minutes,
                })}`}
                href={`/blog/${encodeURIComponent(article.slug)}`}
              />
            ))
          )}
          {articles && articles !== "error" && articles.more && (
            <Row icon="book" title={t("Svi sačuvani članci")} href="/blog?sacuvano=1" />
          )}
        </RowGroup>
      )}
    </>
  );
}
