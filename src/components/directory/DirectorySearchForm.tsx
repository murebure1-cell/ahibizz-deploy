"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { directorySearchSuffix, type SearchRow } from "../../lib/directory-navigation";
import { categoryIcon } from "../../lib/home";
import { categoryToneClass } from "../home/category-tone";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import { Sheet } from "../ui/Sheet";
import type { CategoryOption } from "./BusinessEditor";
import { FilterChoices, FilterFoot, FilterSection, FilterSwitch, filterSheet } from "./FilterSheet";
import styles from "./public-search.module.css";

/**
 * The head of the results (prototype v5, .glava-rez): back to Istraži, the title pill that opens
 * the search screen with what is searched now (`search`, drawn on the server), and the filters
 * button; under it one row of pills: "Sve", "Otvoreno sada", the marks a person can filter by
 * and the main categories. The filters button opens a sheet from the foot of the screen with
 * every filter the search has (the place, the category and its subcategory, and the switches the
 * pills show), with "Očisti sve" and "Prikaži"; a pill switches its filter on its own and keeps
 * the others.
 */
export function DirectorySearchForm({
  search,
  query,
  city,
  categoryId,
  subcategoryId,
  categories,
  featuredOnly = false,
  openNow = false,
  sisterLed = false,
  sisterChip = false,
  womenOnly = false,
  row = null,
  checkedAt,
}: {
  /** The title pill: SearchSheet's trigger with the title and the count. Without it (the design
   * simulator) the pill is a link to search. */
  search?: ReactNode;
  query: string;
  city: string;
  categoryId: string;
  subcategoryId: string;
  categories: CategoryOption[];
  featuredOnly?: boolean | "category" | "all";
  openNow?: boolean;
  /** The "Vodi sestra" filter is on. */
  sisterLed?: boolean;
  /** The chip is offered to accounts with "Pogodnosti za sestre" on, or while the filter is on. */
  sisterChip?: boolean;
  /** The "Za žene" filter is on: businesses whose owner stated "Usluga samo za žene". */
  womenOnly?: boolean;
  /** A home row's sources ("?red="), kept while other filters change. */
  row?: SearchRow | null;
  checkedAt?: string;
}) {
  const t = useT();
  const prefix = useId();
  // What the sheet holds while it is open: nothing is searched until "Prikaži".
  const applied = {
    city,
    category: categoryId,
    subcategory: subcategoryId,
    openNow,
    sisterLed,
    womenOnly,
    row: Boolean(row),
  };
  const [draft, setDraft] = useState(applied);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const appliedFilters = [
    city,
    categoryId,
    subcategoryId,
    openNow,
    sisterLed,
    womenOnly,
    row,
  ].filter(Boolean).length;
  const router = useRouter();
  const refreshedMinute = useRef(0);
  useEffect(() => {
    if (!openNow || !checkedAt) return;
    let timeout: number;
    const update = () => {
      window.clearTimeout(timeout);
      if (document.visibilityState === "hidden") return;
      const time = Date.now();
      const minute = Math.floor(time / 60_000);
      if (
        minute > Math.floor(Date.parse(checkedAt) / 60_000) &&
        refreshedMinute.current !== minute
      ) {
        refreshedMinute.current = minute;
        router.refresh();
      }
      timeout = window.setTimeout(update, 60_000 - (time % 60_000) + 100);
    };
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
    };
  }, [openNow, checkedAt, router]);
  const children = categories.filter((item) => item.parentId === draft.category);
  const draftEmpty =
    !draft.city.trim() &&
    !draft.category &&
    !draft.subcategory &&
    !draft.openNow &&
    !draft.sisterLed &&
    !draft.womenOnly &&
    !draft.row;
  const featured =
    featuredOnly === "all" ? "sve" : featuredOnly === "category" ? "kategorija" : "1";
  // A pill switches its filter on its own, keeping every other filter as it is.
  const kept = {
    q: query,
    mjesto: city,
    categoryId,
    subcategoryId,
    ...(featuredOnly ? { istaknute: featured } : {}),
    ...(row ? { red: row } : {}),
  };
  const toggles = {
    ...(openNow ? { otvoreno: "1" } : {}),
    ...(sisterLed ? { sestre: "1" } : {}),
    ...(womenOnly ? { zene: "1" } : {}),
  };
  const openNowHref = `/pretraga${directorySearchSuffix({
    ...kept,
    ...toggles,
    otvoreno: openNow ? undefined : "1",
  })}`;
  const sisterHref = `/pretraga${directorySearchSuffix({
    ...kept,
    ...toggles,
    sestre: sisterLed ? undefined : "1",
  })}`;
  const womenHref = `/pretraga${directorySearchSuffix({
    ...kept,
    ...toggles,
    zene: womenOnly ? undefined : "1",
  })}`;
  // A category pill replaces the category (and a home row's sources); "Sve" clears them.
  const categoryHref = (id: string) =>
    `/pretraga${directorySearchSuffix({
      ...kept,
      ...toggles,
      categoryId: id || undefined,
      subcategoryId: undefined,
      red: undefined,
    })}`;
  const mains = categories.filter((item) => item.parentId === null);
  const anyCategory = Boolean(categoryId || subcategoryId || row);
  const pills = useRef<HTMLElement>(null);
  // The chosen pill is brought into view, as in the prototype.
  useEffect(() => {
    const chosen = pills.current?.querySelector<HTMLElement>("[data-chosen]");
    chosen?.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
  }, []);
  return (
    <div className={styles.head} data-design="search-form">
      <div className={styles.headRow}>
        <Link
          href="/pocetna"
          className={`ui-round ${styles.back}`}
          data-look="outline"
          aria-label={t("Nazad")}
        >
          <Icon name="chevron" />
        </Link>
        {search ?? (
          <Link href="/pretraga" className={styles.titlePill} prefetch={false}>
            <span className={styles.pillTitle} dir="auto">
              {query || t("Šta tražiš?")}
            </span>
          </Link>
        )}
        <button
          type="button"
          className={`ui-round ${styles.filterToggle}`}
          data-look="outline"
          aria-haspopup="dialog"
          aria-expanded={filtersOpen}
          aria-label={`${t("Filteri")}${appliedFilters > 0 ? ` (${appliedFilters})` : ""}`}
          onClick={() => {
            setDraft(applied);
            setFiltersOpen(true);
          }}
        >
          <Icon name="sliders" />
          {appliedFilters > 0 && <span aria-hidden="true">{appliedFilters}</span>}
        </button>
      </div>
      <nav ref={pills} className={styles.pills} aria-label={t("Kategorije")}>
        <Link
          className={`ui-pill ${styles.pill}`}
          href={categoryHref("")}
          prefetch={false}
          aria-current={anyCategory ? undefined : "true"}
          data-chosen={anyCategory ? undefined : ""}
        >
          <Icon name="grid" />
          <span>{t("Sve")}</span>
        </Link>
        <Link
          className={`ui-pill ${styles.pill}`}
          href={openNowHref}
          prefetch={false}
          aria-current={openNow ? "true" : undefined}
        >
          <Icon name="clock" />
          <span>{t("Otvoreno sada")}</span>
        </Link>
        {(sisterChip || sisterLed) && (
          <Link
            className={`ui-pill ${styles.pill}`}
            href={sisterHref}
            prefetch={false}
            aria-current={sisterLed ? "true" : undefined}
          >
            <Icon name="sister" />
            <span>{t("Vodi sestra")}</span>
          </Link>
        )}
        <Link
          className={`ui-pill ${styles.pill} kat-za-zene`}
          href={womenHref}
          prefetch={false}
          aria-current={womenOnly ? "true" : undefined}
        >
          <Icon name="user" />
          <span>{t("Za žene")}</span>
        </Link>
        {mains.map((item) => {
          const chosen = item.id === categoryId;
          return (
            <Link
              key={item.id}
              className={`ui-pill ${styles.pill} ${categoryToneClass(item.name)}`}
              href={categoryHref(item.id)}
              prefetch={false}
              aria-current={chosen ? "true" : undefined}
              data-chosen={chosen ? "" : undefined}
            >
              <Icon name={item.accommodation ? "bed" : categoryIcon(item.name)} />
              <span>{t(item.name)}</span>
            </Link>
          );
        })}
      </nav>
      <Sheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t("Filteri")}
        closeLabel={t("Zatvori")}
      >
        <Form
          action="/pretraga"
          className={filterSheet.form}
          data-design="search-filters"
          onSubmit={() => setFiltersOpen(false)}
        >
          {query && <input type="hidden" name="q" value={query} />}
          {featuredOnly && <input type="hidden" name="istaknute" value={featured} />}
          {draft.category && <input type="hidden" name="categoryId" value={draft.category} />}
          {draft.subcategory && (
            <input type="hidden" name="subcategoryId" value={draft.subcategory} />
          )}
          {draft.openNow && <input type="hidden" name="otvoreno" value="1" />}
          {draft.sisterLed && <input type="hidden" name="sestre" value="1" />}
          {draft.womenOnly && <input type="hidden" name="zene" value="1" />}
          {draft.row && row && <input type="hidden" name="red" value={row} />}
          {draft.city.trim() && <input type="hidden" name="mjesto" value={draft.city.trim()} />}
          <FilterSection title={t("Grad ili mjesto")}>
            <div className="ui-field">
              <label htmlFor={`${prefix}-city`} className={styles.srOnly}>
                {t("Grad ili mjesto")}
              </label>
              <input
                id={`${prefix}-city`}
                value={draft.city}
                maxLength={100}
                placeholder={t("Npr. Tuzla")}
                enterKeyHint="search"
                onChange={(event) => setDraft({ ...draft, city: event.target.value })}
              />
            </div>
          </FilterSection>
          <FilterChoices
            title={t("Kategorija")}
            value={draft.category}
            // A category replaces a home row's sources, as its pill above does.
            onChange={(value) =>
              setDraft({ ...draft, category: value, subcategory: "", row: false })
            }
            choices={[
              { value: "", label: t("Sve kategorije"), icon: "grid" },
              ...mains.map((item) => ({
                value: item.id,
                label: t(item.name),
                icon: item.accommodation ? ("bed" as const) : categoryIcon(item.name),
                tone: categoryToneClass(item.name),
              })),
            ]}
          />
          {children.length > 0 && (
            <FilterChoices
              title={t("Podkategorija")}
              value={draft.subcategory}
              onChange={(value) => setDraft({ ...draft, subcategory: value })}
              choices={[
                { value: "", label: t("Sve podkategorije") },
                ...children.map((item) => ({ value: item.id, label: t(item.name) })),
              ]}
            />
          )}
          <FilterSection title={t("Prikaži samo")}>
            <div>
              <FilterSwitch
                icon="clock"
                label={t("Otvoreno sada")}
                checked={draft.openNow}
                onChange={(next) => setDraft({ ...draft, openNow: next })}
              />
              <FilterSwitch
                icon="user"
                label={t("Za žene")}
                checked={draft.womenOnly}
                onChange={(next) => setDraft({ ...draft, womenOnly: next })}
              />
              {(sisterChip || sisterLed) && (
                <FilterSwitch
                  icon="sister"
                  label={t("Vodi sestra")}
                  checked={draft.sisterLed}
                  onChange={(next) => setDraft({ ...draft, sisterLed: next })}
                />
              )}
            </div>
          </FilterSection>
          <FilterFoot
            clearDisabled={draftEmpty}
            onClear={() =>
              setDraft({
                city: "",
                category: "",
                subcategory: "",
                openNow: false,
                sisterLed: false,
                womenOnly: false,
                row: false,
              })
            }
          />
        </Form>
      </Sheet>
    </div>
  );
}
