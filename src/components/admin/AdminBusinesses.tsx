"use client";

import Link from "next/link";
import { type FormEvent, useEffect, useMemo, useState } from "react";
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
import { msg } from "../../lib/i18n/translate";
import type { DirectoryBusiness } from "../../server/directory/types";
import { BusinessManager } from "../directory/BusinessManager";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import {
  AdminTable,
  Avatar,
  Empty,
  ErrorBox,
  Facts,
  kit,
  Note,
  Pills,
  SearchField,
  SidePanel,
  SkeletonRows,
  State,
  type Tone,
  Who,
} from "./AdminKit";

/**
 * "Djelatnosti" as the owner approved the drawing on 2026-12-11, in the fifth redesign's look: one
 * list of every business with the states counted, one search over all of them and the card of the
 * chosen business in the side panel. What is done to a business (publish, send back, approve
 * changes, edit, archive, delete) stays in the business's own screen, opened from the card, so no
 * decision is written twice.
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
  { id: "all", label: msg("Sve"), empty: msg("Nema djelatnosti.") },
  { id: "pending", label: msg("Na pregledu"), empty: msg("Ništa ne čeka pregled.") },
  { id: "changes", label: msg("Izmjene čekaju"), empty: msg("Nema izmjena koje čekaju.") },
  { id: "published", label: msg("Objavljene"), empty: msg("Nema objavljenih djelatnosti.") },
  { id: "draft", label: msg("Nacrti"), empty: msg("Nema nacrta.") },
  {
    id: "missingMap",
    label: msg("Bez tačke na mapi"),
    empty: msg("Sve objavljene imaju tačku na mapi."),
  },
  { id: "archived", label: msg("Arhivirane"), empty: msg("Nema arhiviranih djelatnosti.") },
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

function stateOf(item: DirectoryBusiness): [Tone | undefined, string] {
  if (businessSuspended(item)) return ["error", msg("Suspendovana")];
  if (item.status === "pending") return ["wait", msg("Na pregledu")];
  if (hasChanges(item)) return ["wait", msg("Izmjene čekaju")];
  if (item.status === "published") return ["ok", msg("Objavljena")];
  if (item.status === "archived") return [undefined, msg("Arhivirana")];
  return [undefined, msg("Nacrt")];
}
function noteOf(item: DirectoryBusiness): string {
  if (businessSuspended(item))
    return msg("Suspendovana nakon treće opomene. Ne vidi se dok je ne vratiš.");
  if (item.status === "pending")
    return msg("Vlasnik ju je poslao na pregled. Objavi je ili je vrati vlasniku s razlogom.");
  if (hasChanges(item))
    return msg(
      "Objavljena je, a vlasnik je poslao izmjene. Javno se vidi staro dok ih ne odobriš.",
    );
  if (item.status === "published") return msg("Objavljena i vidljiva svima.");
  if (item.status === "archived") return msg("Arhivirana. Ne vidi se; može se vratiti.");
  return msg("Nacrt. Vlasnik je još nije poslao na pregled.");
}
function openLabel(item: DirectoryBusiness): string {
  if (item.status === "pending") return msg("Pregledaj i objavi");
  if (hasChanges(item)) return msg("Pogledaj izmjene");
  return msg("Otvori djelatnost");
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
  initialFilter?: AdminBusinessFilter;
  /** A business to open at once (a link from Danas or Odluke). */
  openBusinessId?: string | null;
};

export function AdminBusinesses({
  expectedAccountId,
  active,
  initialFilter = "all",
  openBusinessId = null,
}: Props) {
  const t = useT();
  const request = useMemo(
    () => directoryActorRequest(expectedAccountId, directoryRequest),
    [expectedAccountId],
  );
  const [filter, setFilter] = useState(initialFilter);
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
            ? msg("Prijava je istekla. Prijavi se ponovo.")
            : msg("Djelatnosti nisu učitane. Pokušaj ponovo."),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [active, showingList, key, request, refresh]);

  const items = list?.key === key ? list.items : null;
  const rows = items ?? [];
  const selectedIndex = selectedId ? rows.findIndex((item) => item.id === selectedId) : -1;
  const selected = selectedIndex >= 0 ? rows[selectedIndex] : undefined;
  const [shown, setShown] = useState<DirectoryBusiness | undefined>(selected);
  useEffect(() => {
    if (selected) setShown(selected);
  }, [selected]);
  const card = selected ?? shown;
  const categoryName = (id: string | null) =>
    (id && categories.find((item) => item.id === id)?.name) || "";
  const emptyText = filters.find((item) => item.id === filter)?.empty ?? msg("Nema djelatnosti.");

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
      <section aria-label={t("Djelatnost")}>
        <div className={kit.toolbar}>
          <button className="button button-small" type="button" onClick={back}>
            <Icon name="arrow" />
            {t("Sve djelatnosti")}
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

  const owner = (item: DirectoryBusiness) => list?.owners[item.ownerId];
  const profile = (item: DirectoryBusiness) =>
    `${businessGaps.length - completenessOfBusiness(item, categories).length}/${businessGaps.length}`;
  return (
    <section aria-label={t("Djelatnosti")}>
      <div className={kit.toolbar}>
        <Pills
          label={t("Stanje djelatnosti")}
          row
          value={filter}
          onChange={choose}
          items={filters.map((item) => ({
            id: item.id,
            label: t(item.label),
            count: list?.counts[item.id],
          }))}
        />
        <form className={kit.searchForm} onSubmit={submit}>
          <SearchField
            label={t("Naziv, grad ili vlasnik, u svim stanjima")}
            value={search}
            maxLength={120}
            onChange={(value) => {
              setSearch(value);
              if (!value && q) {
                setQ("");
                setPage(1);
              }
            }}
          />
        </form>
        <span className={kit.toolbarEnd}>
          <button
            className="button button-ink button-small"
            type="button"
            onClick={() => setAdding(true)}
          >
            <Icon name="plus" />
            {t("Dodaj djelatnost")}
          </button>
        </span>
      </div>
      {error ? (
        <ErrorBox
          text={t(error)}
          retryLabel={t("Osvježi")}
          onRetry={() => setRefresh((value) => value + 1)}
        />
      ) : loading && !items ? (
        <SkeletonRows count={5} />
      ) : items?.length === 0 ? (
        <Empty
          icon={q ? "search" : "shop"}
          title={q ? t("Nema rezultata pretrage.") : t(emptyText)}
        />
      ) : (
        <AdminTable
          label={t("Djelatnosti")}
          busy={loading}
          selected={selectedId}
          onOpen={setSelectedId}
          columns={[
            { label: t("Djelatnost") },
            { label: t("Vlasnik") },
            { label: t("Stanje") },
            { label: t("Profil") },
            { label: t("Izmijenjeno") },
          ]}
          rows={rows.map((item) => {
            const [tone, state] = stateOf(item);
            return {
              key: item.id,
              name: item.title,
              first: (
                <Who
                  name={item.title}
                  sub={[categoryName(item.categoryId), item.city].filter(Boolean).join(" · ")}
                  onOpen={() => setSelectedId(item.id)}
                />
              ),
              cells: [
                [<bdi key="o">{owner(item)?.name ?? t("Vlasnik nepoznat")}</bdi>, t("Vlasnik")],
                [
                  <State key="s" tone={tone}>
                    {t(state)}
                  </State>,
                  t("Stanje"),
                ],
                [profile(item), t("Profil")],
                [day(item.updatedAt), t("Izmijenjeno")],
              ],
            };
          })}
        />
      )}
      {(page > 1 || list?.hasMore) && (
        <nav className={kit.pager} aria-label={t("Stranice djelatnosti")}>
          <button
            className="button button-small"
            type="button"
            disabled={page === 1 || loading}
            onClick={() => setPage(page - 1)}
          >
            {t("Prethodna")}
          </button>
          <span>{t("Stranica {n}", { n: page })}</span>
          <button
            className="button button-small"
            type="button"
            disabled={!list?.hasMore || loading}
            onClick={() => setPage(page + 1)}
          >
            {t("Sljedeća")}
          </button>
        </nav>
      )}
      <SidePanel
        open={selected !== undefined}
        label={
          selected
            ? t("{label}, {i} od {n}", {
                label: t(filters.find((item) => item.id === filter)?.label ?? "Sve"),
                i: selectedIndex + 1,
                n: rows.length,
              })
            : null
        }
        onClose={() => setSelectedId(null)}
        onPrevious={
          selectedIndex > 0 ? () => setSelectedId(rows[selectedIndex - 1]?.id ?? null) : null
        }
        onNext={
          selectedIndex >= 0 && selectedIndex < rows.length - 1
            ? () => setSelectedId(rows[selectedIndex + 1]?.id ?? null)
            : null
        }
        footer={
          card && (
            <>
              {card.status === "published" && (
                <Link className="button" href={`/djelatnosti/${card.id}`} target="_blank">
                  <Icon name="external" />
                  {t("Javni profil")}
                </Link>
              )}
              <button
                className="button button-primary"
                type="button"
                onClick={() => setOpened(card.id)}
              >
                {t(openLabel(card))}
              </button>
            </>
          )
        }
      >
        {card && (
          <BusinessCard
            key={card.id}
            item={card}
            owner={owner(card)}
            category={categoryName(card.categoryId)}
            gaps={completenessOfBusiness(card, categories).map((gap) => t(businessGapLabel[gap]))}
          />
        )}
      </SidePanel>
    </section>
  );
}

function BusinessCard({
  item,
  owner,
  category,
  gaps,
}: {
  item: DirectoryBusiness;
  owner?: { name: string; email: string };
  category: string;
  gaps: string[];
}) {
  const t = useT();
  const [tone, state] = stateOf(item);
  const marks = [
    item.sisterLed && t("Vodi sestra"),
    item.womenOnlyService && t("Samo za žene"),
  ].filter(Boolean);
  return (
    <div>
      <div className={`${kit.who} ${kit.person}`}>
        <Avatar name={item.title} size={64} />
        <div className={kit.whoText}>
          <State tone={tone}>{t(state)}</State>
          <h2>
            <bdi>{item.title}</bdi>
          </h2>
          <p className={kit.panelSub}>{[category, item.city].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <div className={kit.panelBlock}>
        <Note
          tone={tone === "error" ? "error" : tone === "wait" ? "wait" : undefined}
          icon={tone === "error" ? "warning" : "info"}
        >
          {t(noteOf(item))}
        </Note>
      </div>
      <div className={kit.panelBlock}>
        <Facts
          rows={[
            [
              t("Vlasnik"),
              owner ? (
                <bdi key="o">
                  {owner.name} · {owner.email}
                </bdi>
              ) : (
                t("Nepoznat")
              ),
            ],
            [t("Nedostaje"), gaps.length ? gaps.join(", ") : t("Ništa, profil je potpun")],
            [
              t("Tačka na mapi"),
              item.latitude !== null && item.longitude !== null ? t("Postavljena") : t("Nema"),
            ],
            ...(marks.length ? ([[t("Oznake"), marks.join(" · ")]] as [string, string][]) : []),
            [t("Izmijenjeno"), day(item.updatedAt)],
          ]}
        />
      </div>
    </div>
  );
}
