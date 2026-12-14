"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { type ArticleCategory, articleCategories } from "../../lib/content-hub";
import { favoriteId } from "../../lib/favorites";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import {
  createSavedListsApi,
  quotedListName,
  type SavedListSummary,
  SavedListsClientError,
  savedListLimits,
} from "../../lib/saved-lists";
import type { SavedSearch } from "../../lib/saved-search";
import { EmptyState } from "../EmptyState";
import { Icon } from "../Icon";
import { useI18n, useT } from "../i18n/LocaleProvider";
import { Row, RowGroup } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { useFavorites } from "./FavoritesProvider";
import styles from "./favorites.module.css";
import { SavedBusinesses } from "./SavedBusinesses";
import { SavedList } from "./SavedList";
import {
  ConfirmDeleteList,
  ListCollage,
  ListNameForm,
  listImages,
  useListCount,
} from "./SavedListParts";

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
 * the saved searches and the saved articles as rows. After them come the account's own lists
 * (the owner's "DA" of 11. 12. 2026.): a tile each with the photographs of its first businesses,
 * "Napravi novu listu" under them and "Uredi" beside the title, which puts a cross on each list to
 * delete it. A list opens on the same address with its id (`lista=<id>`).
 */
export function SavedOverview({
  active,
  expectedAccountId,
}: {
  active: boolean;
  expectedAccountId: string;
}) {
  const t = useT();
  const { locale } = useI18n();
  const toast = useToast();
  const count = useListCount();
  const favorites = useFavorites();
  const mutation = favorites?.mutation ?? 0;
  const listsApi = useMemo(() => createSavedListsApi(), []);
  const pathname = usePathname();
  const open = useSearchParams().get("lista");
  const ownOpen = favoriteId(open) ? open : null;
  const [lists, setLists] = useState<SavedListSummary[] | "error" | null>(null);
  const [listReload, setListReload] = useState(0);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState("");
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

  // The account's own lists, again after every heart (mutation) and every change made here.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mutation and listReload only ask for a fresh read.
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    listsApi
      .overview(expectedAccountId, controller.signal)
      .then((value) => setLists(value.lists))
      .catch(() => {
        if (!controller.signal.aborted) setLists("error");
      });
    return () => controller.abort();
  }, [active, expectedAccountId, listsApi, mutation, listReload]);
  const ownLists = Array.isArray(lists) ? lists : [];
  // Nothing left to edit: the crosses go with the last list.
  useEffect(() => {
    if (editing && Array.isArray(lists) && !lists.length) setEditing(false);
  }, [editing, lists]);

  async function create(name: string) {
    setBusy(true);
    setCreateError("");
    try {
      await listsApi.create(name, expectedAccountId);
      setCreating(false);
      setListReload((value) => value + 1);
      toast(t("Lista {lista} je napravljena.", { lista: quotedListName(name, locale) }));
    } catch (failure) {
      setCreateError(
        failure instanceof SavedListsClientError && failure.code === "SAVED_LIST_LIMIT"
          ? t("Imaš {count} lista, koliko ih AhiBizz najviše čuva. Obriši jednu pa napravi novu.", {
              count: savedListLimits.lists,
            })
          : t("Lista nije napravljena. Pokušaj ponovo."),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!active) return null;
  const counted = (value: Loaded<unknown>) =>
    value && value !== "error" ? value.items.length : null;
  // Nothing saved anywhere: the drawn empty screen (board Ništa sačuvano). The businesses stay
  // mounted, hidden, so they still report their count and their photographs.
  const empty = (value: Loaded<unknown>) =>
    Boolean(value && value !== "error" && !value.items.length);
  const nothing =
    businesses === 0 && empty(searches) && empty(articles) && Array.isArray(lists) && !lists.length;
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
  const away = Boolean(opened || ownOpen);
  return (
    <>
      {nothing && !away && (
        <EmptyState
          icon="heart"
          title={t("Napravi svoju prvu listu")}
          text={t("Dok tražiš, dodirni srce da sačuvaš djelatnost u listu.")}
          action={{ href: "/pretraga", label: t("Pronađi djelatnost") }}
        />
      )}
      <div className={styles.overview} hidden={nothing || away}>
        {ownLists.length > 0 && (
          // "Uredi" stands beside the big title above (prototype v5, Sačuvano).
          <div className={styles.overviewTools}>
            <button
              type="button"
              className="ui-pill"
              aria-pressed={editing}
              onClick={() => setEditing((value) => !value)}
            >
              {editing ? t("Gotovo") : t("Uredi")}
            </button>
          </div>
        )}
        <ul className={styles.collections} data-stagger="" data-editing={editing || undefined}>
          {tiles.map((tile) => (
            <li key={tile.name} hidden={editing}>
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
          {ownLists.map((list) => (
            <li key={list.id} className={styles.ownList}>
              {editing ? (
                <>
                  <span className={styles.collection}>
                    <ListCollage images={listImages(list.preview)} />
                    <strong dir="auto">{list.name}</strong>
                    <small>{count(list.count)}</small>
                  </span>
                  <button
                    type="button"
                    className={`ui-round ${styles.listDelete}`}
                    data-look="photo"
                    aria-label={t("Obriši listu {lista}", {
                      lista: quotedListName(list.name, locale),
                    })}
                    onClick={() => setDeleting({ id: list.id, name: list.name })}
                  >
                    <Icon name="close" />
                  </button>
                </>
              ) : (
                <Link className={styles.collection} href={listHref(list.id)}>
                  <ListCollage images={listImages(list.preview)} />
                  <strong dir="auto">{list.name}</strong>
                  <small>{count(list.count)}</small>
                </Link>
              )}
            </li>
          ))}
        </ul>
        {lists === "error" && (
          <p className={styles.sheetText} role="status">
            {t("Liste trenutno nisu dostupne.")}
          </p>
        )}
        {!editing && Array.isArray(lists) && (
          <div className={styles.newList}>
            <button
              type="button"
              className="button"
              aria-haspopup="dialog"
              onClick={() => {
                setCreateError("");
                setCreating(true);
              }}
            >
              <Icon name="plus" />
              {t("Napravi novu listu")}
            </button>
          </div>
        )}
      </div>
      {ownOpen && (
        <SavedList key={ownOpen} id={ownOpen} accountId={expectedAccountId} backHref={backHref} />
      )}
      <Sheet
        open={creating}
        onClose={() => setCreating(false)}
        title={t("Nova lista")}
        closeLabel={t("Zatvori")}
      >
        {creating && (
          <ListNameForm submit={t("Napravi")} busy={busy} error={createError} onSubmit={create} />
        )}
      </Sheet>
      <ConfirmDeleteList
        list={deleting}
        accountId={expectedAccountId}
        onClose={() => setDeleting(null)}
        onDeleted={() => setListReload((value) => value + 1)}
      />
      {opened && (
        <>
          <div className={styles.collectionBar}>
            <Link className="ui-round" href={backHref} aria-label={t("Nazad na Sačuvano")}>
              <Icon name="chevron" data-back="" />
            </Link>
          </div>
          <header className={styles.collectionTitle}>
            <h1>{opened.title}</h1>
            {opened.sub && <p>{opened.sub}</p>}
          </header>
        </>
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
