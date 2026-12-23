"use client";

import Link from "next/link";
import {
  type CSSProperties,
  type FormEvent,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { adminSectionPath } from "../../lib/admin-navigation";
import {
  businessGapLabel,
  businessGaps,
  completenessOfBusiness,
} from "../../lib/business-completeness";
import {
  businessSuspended,
  type DirectoryReply,
  directoryAccessDenied,
  directoryActorRequest,
  directoryRequest,
} from "../../lib/directory-client";
import type { DirectoryBusiness } from "../../server/directory/types";
import { BusinessManager } from "../directory/BusinessManager";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { LoadingSkeleton } from "../LoadingSkeleton";
import look from "./account-approvals.module.css";
import styles from "./admin.module.css";
import table from "./admin-table.module.css";

/**
 * "Djelatnosti" as the owner approved the drawing on 2026-12-11: one list of every business with
 * the states counted, one search over all of them and the card of the chosen business beside it.
 * What is done to a business (publish, send back, approve changes, edit, archive, delete) stays in
 * the business's own screen, opened from the card, so no decision is written twice.
 */
export type AdminBusinessFilter =
  | "all"
  | "pending"
  | "changes"
  | "published"
  | "draft"
  | "missingMap"
  | "archived";
const filters: { id: AdminBusinessFilter; label: string; empty: string }[] = [
  { id: "all", label: "Sve", empty: "Nema djelatnosti." },
  { id: "pending", label: "Na pregledu", empty: "Ništa ne čeka pregled." },
  { id: "changes", label: "Izmjene čekaju", empty: "Nema izmjena koje čekaju." },
  { id: "published", label: "Objavljene", empty: "Nema objavljenih djelatnosti." },
  { id: "draft", label: "Nacrti", empty: "Nema nacrta." },
  { id: "missingMap", label: "Bez tačke na mapi", empty: "Sve objavljene imaju tačku na mapi." },
  { id: "archived", label: "Arhivirane", empty: "Nema arhiviranih djelatnosti." },
];
const filterParams: Record<AdminBusinessFilter, Record<string, string>> = {
  all: {},
  pending: { status: "pending" },
  changes: { changes: "1" },
  published: { status: "published" },
  draft: { status: "draft" },
  missingMap: { map: "missing" },
  archived: { status: "archived" },
};
export function adminBusinessListPath(filter: AdminBusinessFilter, page: number, q: string) {
  const params = new URLSearchParams({ page: String(page), ...filterParams[filter] });
  if (q) params.set("q", q);
  return `admin?${params}`;
}
const hasChanges = (item: DirectoryBusiness) =>
  item.status === "published" && Boolean(item.editorialRevision || item.pendingMedia);

function stateOf(item: DirectoryBusiness): { label: string; kind: string } {
  if (businessSuspended(item)) return { label: "Suspendovana", kind: "bad" };
  if (item.status === "pending") return { label: "Na pregledu", kind: "wait" };
  if (hasChanges(item)) return { label: "Izmjene čekaju", kind: "wait" };
  if (item.status === "published") return { label: "Objavljena", kind: "ok" };
  if (item.status === "archived") return { label: "Arhivirana", kind: "off" };
  return { label: "Nacrt", kind: "off" };
}
function noteOf(item: DirectoryBusiness): string {
  if (businessSuspended(item))
    return "Suspendovana nakon treće opomene. Ne vidi se dok je ne vratiš.";
  if (item.status === "pending")
    return "Vlasnik ju je poslao na pregled. Objavi je ili je vrati vlasniku s razlogom.";
  if (hasChanges(item))
    return "Objavljena je, a vlasnik je poslao izmjene. Javno se vidi staro dok ih ne odobriš.";
  if (item.status === "published") return "Objavljena i vidljiva svima.";
  if (item.status === "archived") return "Arhivirana. Ne vidi se; može se vratiti.";
  return "Nacrt. Vlasnik je još nije poslao na pregled.";
}
function openLabel(item: DirectoryBusiness): string {
  if (item.status === "pending") return "Pregledaj i objavi";
  if (hasChanges(item)) return "Pogledaj izmjene";
  return "Otvori djelatnost";
}
/** "11. 12. 2026." without Intl, which has no Bosnian data on every device. */
function day(value: string): string {
  const date = new Date(value);
  return `${date.getDate()}. ${date.getMonth() + 1}. ${date.getFullYear()}.`;
}

type Category = { id: string; name: string; parentId: string | null };
type ListState = {
  key: string;
  items: DirectoryBusiness[];
  hasMore: boolean;
  owners: Record<string, { name: string; email: string }>;
  counts: Partial<Record<AdminBusinessFilter, number>>;
};
type Props = {
  expectedAccountId: string;
  active: boolean;
  /** Opened as the queue of what waits for a look. */
  waiting: boolean;
  /** A business to open at once (a link from Danas or Odluke). */
  openBusinessId?: string | null;
};

export function AdminBusinesses({
  expectedAccountId,
  active,
  waiting,
  openBusinessId = null,
}: Props) {
  const t = useT();
  const request = useMemo(
    () => directoryActorRequest(expectedAccountId, directoryRequest),
    [expectedAccountId],
  );
  const [filter, setFilter] = useState<AdminBusinessFilter>(waiting ? "pending" : "all");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [list, setList] = useState<ListState | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(openBusinessId);
  const [adding, setAdding] = useState(false);
  const searchId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const panel = useRef<HTMLElement>(null);
  const key = adminBusinessListPath(filter, page, q);
  const showingList = !opened && !adding;

  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh re-reads the list on request and on return from a business.
  useEffect(() => {
    if (!active || !showingList) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    Promise.all([
      request(key, { signal: controller.signal }),
      request("categories", { signal: controller.signal }),
    ])
      .then(([data, taxonomy]: [DirectoryReply, DirectoryReply]) => {
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.items) || typeof data.hasMore !== "boolean")
          throw new Error("UNAVAILABLE");
        setList({
          key,
          items: data.items,
          hasMore: data.hasMore,
          owners: data.owners ?? {},
          counts: (data.counts ?? {}) as ListState["counts"],
        });
        if (Array.isArray(taxonomy.categories)) setCategories(taxonomy.categories);
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setError(
          directoryAccessDenied(failure)
            ? "Prijava je istekla. Prijavi se ponovo."
            : "Djelatnosti nisu učitane. Pokušaj ponovo.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [active, showingList, key, request, refresh]);

  const items = list?.key === key ? list.items : null;
  const selected = items?.find((item) => item.id === selectedId) ?? null;
  const categoryName = (id: string | null) =>
    (id && categories.find((item) => item.id === id)?.name) || "";
  const emptyText = filters.find((item) => item.id === filter)?.empty ?? "Nema djelatnosti.";

  function choose(next: AdminBusinessFilter) {
    setFilter(next);
    setPage(1);
    setSelectedId(null);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = search.trim().slice(0, 120);
    setSearch(next);
    setQ(next);
    setPage(1);
    setSelectedId(null);
  }
  function back() {
    // A link from Danas named this business: going back must not reopen it on a reload.
    if (new URLSearchParams(window.location.search).has("djelatnost"))
      window.history.replaceState(null, "", adminSectionPath("businesses"));
    setOpened(null);
    setAdding(false);
    setRefresh((value) => value + 1);
  }

  if (opened || adding)
    return (
      <section className={styles.card} aria-label="Djelatnost">
        <div className={styles.cardToolbar}>
          <button className={styles.secondary} type="button" onClick={back}>
            ← Sve djelatnosti
          </button>
        </div>
        <BusinessManager
          key={opened ?? "nova"}
          expectedAccountId={expectedAccountId}
          active={active}
          isOwner
          initialAll
          adminVerification
          embedded
          onlyBusinessId={opened}
          startCreation={adding}
          onCreationClosed={adding ? back : undefined}
        />
      </section>
    );

  return (
    <section className={styles.card} aria-label="Djelatnosti">
      <div className={styles.cardToolbar}>
        <button className={styles.primary} type="button" onClick={() => setAdding(true)}>
          Dodaj djelatnost
        </button>
        <button
          className={styles.secondary}
          type="button"
          disabled={loading}
          onClick={() => setRefresh((value) => value + 1)}
        >
          Osvježi
        </button>
      </div>
      <form className={`${styles.accountSearch} ${look.search}`} onSubmit={submit}>
        <label htmlFor={searchId}>Pretraži djelatnosti</label>
        <div>
          <input
            id={searchId}
            type="search"
            value={search}
            maxLength={120}
            placeholder="Naziv, grad ili vlasnik, u svim stanjima"
            onChange={(event) => {
              setSearch(event.target.value);
              if (!event.target.value && q) {
                setQ("");
                setPage(1);
              }
            }}
          />
          <button className={styles.secondary} type="submit">
            Pretraži
          </button>
        </div>
      </form>
      <fieldset className={`${styles.accountFilters} ${look.chips}`}>
        <legend>Stanje djelatnosti</legend>
        {filters.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={filter === item.id}
            onClick={() => choose(item.id)}
          >
            {item.label}
            {list?.counts[item.id] !== undefined && (
              <span className={look.count}>{list.counts[item.id]}</span>
            )}
          </button>
        ))}
      </fieldset>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {loading && !items && <LoadingSkeleton label="Dohvaćanje djelatnosti…" />}
      {items?.length === 0 && (
        <div className={styles.empty}>
          <Icon name="check" />
          <h3>{q ? "Nema rezultata pretrage." : emptyText}</h3>
        </div>
      )}
      {!!items?.length && (
        <div className={look.workspace}>
          <ul ref={listRef} className={`${look.list} ${table.rows}`} aria-busy={loading}>
            {/* As drawn ("Zahtjevi za objavu"): a table; the chosen one opens its card beside it. */}
            <li className={`${table.tr} ${table.th}`} aria-hidden="true">
              <span className={table.c}>Djelatnost</span>
              <span className={table.c}>Vlasnik</span>
              <span className={`${table.c} ${table.wide}`}>Kategorija</span>
              <span className={table.fix} style={{ "--w": "130px" } as CSSProperties}>
                Stanje
              </span>
            </li>
            {items.map((item) => {
              const state = stateOf(item);
              const owner = list?.owners[item.ownerId];
              const gaps = completenessOfBusiness(item, categories).length;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={look.row}
                    aria-pressed={item.id === selectedId}
                    onClick={() => {
                      setSelectedId(item.id);
                      // On a phone the card stands under the list: bring it into view.
                      const card = panel.current;
                      if (card && listRef.current && card.offsetTop > listRef.current.offsetTop + 8)
                        requestAnimationFrame(() =>
                          card.scrollIntoView({ behavior: "smooth", block: "start" }),
                        );
                    }}
                  >
                    <span className={table.c}>
                      <strong dir="auto">{item.title}</strong>
                      <small dir="auto">
                        {[
                          item.city,
                          `profil ${businessGaps.length - gaps}/${businessGaps.length}`,
                          day(item.updatedAt),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </span>
                    <span className={table.c} dir="auto">
                      {owner ? owner.name : "Vlasnik nepoznat"}
                    </span>
                    <span className={`${table.c} ${table.wide}`} dir="auto">
                      {categoryName(item.categoryId)}
                    </span>
                    <span
                      className={`${look.pills} ${table.fix}`}
                      style={{ "--w": "130px" } as CSSProperties}
                    >
                      <span data-kind={state.kind}>{state.label}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <aside ref={panel} className={look.panel} aria-label="Djelatnost">
            {!selected ? (
              <p className={look.hint}>Izaberi djelatnost da vidiš sve o njoj.</p>
            ) : (
              <BusinessCard
                item={selected}
                owner={list?.owners[selected.ownerId]}
                category={categoryName(selected.categoryId)}
                gaps={completenessOfBusiness(selected, categories).map((gap) =>
                  t(businessGapLabel[gap]),
                )}
                onOpen={() => setOpened(selected.id)}
              />
            )}
          </aside>
        </div>
      )}
      {(page > 1 || list?.hasMore) && (
        <div className={styles.pagination}>
          <button
            className={styles.secondary}
            type="button"
            disabled={page === 1 || loading}
            onClick={() => setPage(page - 1)}
          >
            Prethodna
          </button>
          <span>{page}</span>
          <button
            className={styles.secondary}
            type="button"
            disabled={!list?.hasMore || loading}
            onClick={() => setPage(page + 1)}
          >
            Sljedeća
          </button>
        </div>
      )}
    </section>
  );
}

function BusinessCard({
  item,
  owner,
  category,
  gaps,
  onOpen,
}: {
  item: DirectoryBusiness;
  owner?: { name: string; email: string };
  category: string;
  gaps: string[];
  onOpen: () => void;
}) {
  const state = stateOf(item);
  const marks = [
    item.sisterLed && "Vlasnica je sestra",
    item.womenOnlyService && "Samo za žene",
  ].filter(Boolean);
  return (
    <>
      <div className={look.panelHead}>
        <h3 dir="auto">{item.title}</h3>
        <span dir="auto">{[category, item.city].filter(Boolean).join(" · ")}</span>
      </div>
      <p className={look.state} data-kind={state.kind}>
        {noteOf(item)}
      </p>
      <div className={look.panelActions}>
        <button className={styles.primary} type="button" onClick={onOpen}>
          {openLabel(item)}
        </button>
        {item.status === "published" && (
          <Link className={styles.secondary} href={`/djelatnosti/${item.id}`} target="_blank">
            Javni profil
          </Link>
        )}
      </div>
      <dl className={look.facts}>
        <div>
          <dt>Vlasnik</dt>
          <dd dir="auto">{owner ? `${owner.name} · ${owner.email}` : "Nepoznat"}</dd>
        </div>
        <div>
          <dt>Nedostaje</dt>
          <dd>{gaps.length ? gaps.join(", ") : "Ništa, profil je potpun"}</dd>
        </div>
        <div>
          <dt>Tačka na mapi</dt>
          <dd>{item.latitude !== null && item.longitude !== null ? "Postavljena" : "Nema"}</dd>
        </div>
        {marks.length > 0 && (
          <div>
            <dt>Oznake</dt>
            <dd>{marks.join(" · ")}</dd>
          </div>
        )}
        <div>
          <dt>Izmijenjeno</dt>
          <dd>{day(item.updatedAt)}</dd>
        </div>
      </dl>
    </>
  );
}
