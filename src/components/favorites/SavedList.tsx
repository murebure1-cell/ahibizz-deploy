"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  createSavedListsApi,
  quotedListName,
  type SavedListPage,
  SavedListsClientError,
} from "../../lib/saved-lists";
import { publicBusinessView } from "../../server/directory/public-view";
import type { DirectoryCategory, PublicDirectoryBusiness } from "../../server/directory/types";
import { DirectoryResultCard } from "../directory/DirectoryResultCard";
import { EmptyState } from "../EmptyState";
import { Icon } from "../Icon";
import { useI18n, useT } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import { Row, RowGroup } from "../ui/Rows";
import { Sheet } from "../ui/Sheet";
import { useToast } from "../ui/Toast";
import { useFavorites } from "./FavoritesProvider";
import styles from "./favorites.module.css";
import { ConfirmDeleteList, ListNameForm, useListCount } from "./SavedListParts";

type Loaded = { list: SavedListPage["list"]; items: PublicDirectoryBusiness[]; hasMore: boolean };

/**
 * One of the account's own lists (prototype v5, Kolekcija): back to Sačuvano, the name big and the
 * count under it, the businesses as big cards with their hearts. "Opcije liste" holds "Preimenuj
 * listu", "Ukloni djelatnosti" (a cross on each card; the business stays saved) and "Obriši
 * listu" with its confirmation, as drawn.
 */
export function SavedList({
  id,
  accountId,
  backHref,
}: {
  id: string;
  accountId: string;
  backHref: string;
}) {
  const t = useT();
  const { locale } = useI18n();
  const toast = useToast();
  const count = useListCount();
  const favorites = useFavorites();
  const mutation = favorites?.mutation ?? 0;
  const api = useMemo(() => createSavedListsApi(), []);
  const [data, setData] = useState<Loaded | "missing" | "error" | null>(null);
  const [pages, setPages] = useState(1);
  const [reload, setReload] = useState(0);
  const [categories, setCategories] = useState<DirectoryCategory[]>([]);
  const [sheet, setSheet] = useState<"options" | "rename" | "delete" | null>(null);
  const [removing, setRemoving] = useState(false);
  // Deleted from here: nothing more to read while the way back to Sačuvano is taken.
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // A sheet's own close (its dialog closing) clears only that sheet: going from "Opcije liste" to
  // the next sheet closes the first dialog after the next one is already chosen.
  const closeSheet = (name: "options" | "rename" | "delete") => () =>
    setSheet((open) => (open === name ? null : open));

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/directory/categories", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (Array.isArray(value?.categories)) setCategories(value.categories);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a change of a heart (mutation) or of the list (reload) reads the pages again.
  useEffect(() => {
    if (gone) return;
    const controller = new AbortController();
    void (async () => {
      try {
        let items: PublicDirectoryBusiness[] = [];
        let last: SavedListPage | null = null;
        for (let page = 1; page <= pages; page++) {
          last = await api.list(id, page, accountId, controller.signal);
          items = [...items, ...last.items];
          if (!last.hasMore) break;
        }
        if (last && !controller.signal.aborted)
          setData({ list: last.list, items, hasMore: last.hasMore });
      } catch (failure) {
        if (controller.signal.aborted) return;
        setData(
          failure instanceof SavedListsClientError && failure.status === 404 ? "missing" : "error",
        );
      }
    })();
    return () => controller.abort();
  }, [api, id, accountId, pages, reload, mutation, gone]);
  // The crosses go with the last business.
  const empty = data !== null && typeof data === "object" && data.items.length === 0;
  useEffect(() => {
    if (empty) setRemoving(false);
  }, [empty]);

  async function rename(name: string) {
    setBusy(true);
    setError("");
    try {
      await api.rename(id, name, accountId);
      setSheet(null);
      setReload((value) => value + 1);
      toast(t("Lista je preimenovana."));
    } catch {
      setError(t("Naziv nije sačuvan. Pokušaj ponovo."));
    } finally {
      setBusy(false);
    }
  }
  async function take(business: PublicDirectoryBusiness, name: string) {
    try {
      await api.take(id, business.id, accountId);
      setReload((value) => value + 1);
      favorites?.touch();
      toast(t("Uklonjeno iz liste {lista}", { lista: quotedListName(name, locale) }));
    } catch {
      toast(t("Djelatnost nije uklonjena iz liste. Pokušaj ponovo."));
    }
  }

  const head = (title: string | null, sub: string | null, options: boolean) => (
    <>
      <div className={styles.collectionBar}>
        <Link className="ui-round" href={backHref} aria-label={t("Nazad na Sačuvano")}>
          <Icon name="chevron" data-back="" />
        </Link>
        {options && (
          <button
            type="button"
            className="ui-round"
            aria-label={t("Opcije liste")}
            aria-haspopup="dialog"
            onClick={() => setSheet("options")}
          >
            <Icon name="more" />
          </button>
        )}
      </div>
      <header className={styles.collectionTitle}>
        <h1 dir="auto">{title ?? t("Sačuvano")}</h1>
        {sub && <p>{sub}</p>}
      </header>
    </>
  );

  if (data === null)
    return (
      <>
        {head(null, null, false)}
        <LoadingSkeleton label={t("Sačuvano")} rows={2} />
      </>
    );
  if (data === "missing" || data === "error")
    return (
      <>
        {head(null, null, false)}
        <EmptyState
          icon="heart"
          title={
            data === "missing"
              ? t("Ova lista više ne postoji.")
              : t("Liste trenutno nisu dostupne.")
          }
          action={{ href: backHref, label: t("Nazad na Sačuvano") }}
        />
      </>
    );
  const { list, items } = data;
  return (
    <>
      {head(list.name, count(list.count), true)}
      {removing && (
        <div className={styles.removingBar}>
          <p>{t("Dodirni križić da djelatnost ukloniš iz liste. Ostaje sačuvana.")}</p>
          <button
            type="button"
            className="ui-pill"
            aria-pressed="true"
            onClick={() => setRemoving(false)}
          >
            {t("Gotovo")}
          </button>
        </div>
      )}
      {items.length ? (
        <div className={styles.grid} data-list="">
          {items.map((item) => {
            const business = publicBusinessView(item, categories);
            return (
              <div key={item.id} className={styles.listCard}>
                <DirectoryResultCard business={business} />
                {removing && (
                  <button
                    type="button"
                    className={`ui-round ${styles.listRemove}`}
                    data-look="photo"
                    aria-label={`${t("Ukloni iz liste")} — ${business.title}`}
                    onClick={() => void take(item, list.name)}
                  >
                    <Icon name="close" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon="heart"
          title={t("Lista je prazna.")}
          text={t("Dodirni srce na djelatnosti da je sačuvaš ovdje.")}
          action={{ href: "/pretraga", label: t("Pronađi djelatnost") }}
        />
      )}
      {data.hasMore && (
        <button
          type="button"
          className={`button ${styles.more}`}
          onClick={() => setPages((value) => value + 1)}
        >
          {t("Prikaži još")}
        </button>
      )}
      <Sheet
        open={sheet === "options"}
        onClose={closeSheet("options")}
        title={list.name}
        closeLabel={t("Zatvori")}
      >
        <div className={styles.sheetRows}>
          <RowGroup>
            <Row icon="sliders" title={t("Preimenuj listu")} onClick={() => setSheet("rename")} />
            {items.length > 0 && (
              <Row
                icon="close"
                title={t("Ukloni djelatnosti")}
                onClick={() => {
                  setSheet(null);
                  setRemoving(true);
                }}
              />
            )}
            <Row
              icon="block"
              title={t("Obriši listu")}
              tone="danger"
              onClick={() => setSheet("delete")}
            />
          </RowGroup>
        </div>
      </Sheet>
      <Sheet
        open={sheet === "rename"}
        onClose={closeSheet("rename")}
        title={t("Preimenuj listu")}
        closeLabel={t("Zatvori")}
      >
        {sheet === "rename" && (
          <ListNameForm
            initial={list.name}
            submit={t("Sačuvaj")}
            busy={busy}
            error={error}
            onSubmit={rename}
          />
        )}
      </Sheet>
      <ConfirmDeleteList
        list={sheet === "delete" ? { id: list.id, name: list.name } : null}
        accountId={accountId}
        onClose={closeSheet("delete")}
        onDeleted={() => setGone(true)}
        afterHref={backHref}
      />
    </>
  );
}
