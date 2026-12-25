"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  type DirectorySearchParams,
  directorySearchSuffix,
  type SearchRow,
} from "../../lib/directory-navigation";
import { Icon } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import sheetStyles from "../ui/sheet.module.css";
import type { CategoryOption } from "./BusinessEditor";
import { CategoryMark } from "./CategoryMark";
import styles from "./public-search.module.css";

/** The Play app's map (Phosphor "map-trifold"); the shared icons have none yet. */
function MapIcon() {
  return (
    <svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
      <path d="M228.92,49.69a8,8,0,0,0-6.86-1.45L160.93,63.52,99.58,32.84a8,8,0,0,0-5.52-.6l-64,16A8,8,0,0,0,24,56V200a8,8,0,0,0,9.94,7.76l61.13-15.28,61.35,30.68A8.15,8.15,0,0,0,160,224a8,8,0,0,0,1.94-.24l64-16A8,8,0,0,0,232,200V56A8,8,0,0,0,228.92,49.69ZM104,52.94l48,24V203.06l-48-24ZM40,62.25l48-12v127.5l-48,12Zm176,131.5-48,12V78.25l48-12Z" />
    </svg>
  );
}

/** The list even with no filter left: the bare address opens the phone on the category tiles. */
const searchHref = (params: DirectorySearchParams) =>
  `/pretraga${directorySearchSuffix(params) || "?page=1"}`;

export function DirectorySearchForm({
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
  title,
  start,
}: {
  query: string;
  city: string;
  categoryId: string;
  subcategoryId: string;
  categories: CategoryOption[];
  featuredOnly?: boolean | "category" | "all";
  openNow?: boolean;
  /** The "Vlasnica je sestra" filter is on. */
  sisterLed?: boolean;
  /** The chip is offered to accounts with "Pogodnosti za sestre" on, or while the filter is on. */
  sisterChip?: boolean;
  /** The "Za žene" filter is on: businesses whose owner stated "Usluga samo za žene". */
  womenOnly?: boolean;
  /** A home row's sources ("?red="), kept while other filters change. */
  row?: SearchRow | null;
  checkedAt?: string;
  /** The page's heading; on the phone the chosen city stands beside it. */
  title?: string;
  /** Nothing is asked for yet: the phone shows the field and this line over the category tiles. */
  start?: { count: string | null };
}) {
  const t = useT();
  const prefix = useId();
  const [category, setCategory] = useState(categoryId);
  const [subcategory, setSubcategory] = useState(subcategoryId);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const cityField = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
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
  const mapHref = city ? `/mapa?${new URLSearchParams({ grad: city })}` : "/mapa";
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
  const children = categories.filter((item) => item.parentId === category);
  const featured =
    featuredOnly === "all" ? "sve" : featuredOnly === "category" ? "kategorija" : "1";
  // A chip switches its filter on its own, keeping every other filter as it is.
  const kept = {
    q: query,
    mjesto: city,
    categoryId,
    subcategoryId,
    ...(featuredOnly ? { istaknute: featured } : {}),
    ...(row ? { red: row } : {}),
  };
  const openNowHref = searchHref({
    ...kept,
    ...(sisterLed ? { sestre: "1" } : {}),
    ...(womenOnly ? { zene: "1" } : {}),
    ...(openNow ? {} : { otvoreno: "1" }),
  });
  const sisterHref = searchHref({
    ...kept,
    ...(openNow ? { otvoreno: "1" } : {}),
    ...(womenOnly ? { zene: "1" } : {}),
    ...(sisterLed ? {} : { sestre: "1" }),
  });
  const womenHref = searchHref({
    ...kept,
    ...(openNow ? { otvoreno: "1" } : {}),
    ...(sisterLed ? { sestre: "1" } : {}),
    ...(womenOnly ? {} : { zene: "1" }),
  });
  const flags = {
    ...(openNow ? { otvoreno: "1" } : {}),
    ...(sisterLed ? { sestre: "1" } : {}),
    ...(womenOnly ? { zene: "1" } : {}),
  };
  const categoryHref = (id: string) =>
    searchHref({ ...kept, ...flags, categoryId: id, subcategoryId: "" });
  const topCategories = categories.filter((item) => item.parentId === null);
  function openFilters(focusCity = false) {
    setFiltersOpen(true);
    if (!sheet.current?.open) sheet.current?.showModal();
    // The field is in the sheet that has just been opened.
    if (focusCity) requestAnimationFrame(() => cityField.current?.focus());
  }
  return (
    <Form
      action="/pretraga"
      className={styles.form}
      data-design="search-form"
      data-start={start ? "" : undefined}
      onSubmit={() => sheet.current?.close()}
    >
      {featuredOnly && <input type="hidden" name="istaknute" value={featured} />}
      {openNow && <input type="hidden" name="otvoreno" value="1" />}
      {sisterLed && <input type="hidden" name="sestre" value="1" />}
      {womenOnly && <input type="hidden" name="zene" value="1" />}
      {row && <input type="hidden" name="red" value={row} />}
      {title && (
        <div className={styles.head}>
          <h1 className={styles.title}>{title}</h1>
          {start ? (
            <Link className={styles.round} href={mapHref} prefetch={false} aria-label={t("Mapa")}>
              <MapIcon />
            </Link>
          ) : (
            <button type="button" className={styles.cityPill} onClick={() => openFilters(true)}>
              <Icon name="pin" />
              <span dir="auto">{city || t("Svi gradovi")}</span>
            </button>
          )}
        </div>
      )}
      <div className={styles.bar}>
        <div className={styles.field}>
          <button type="submit" aria-label={t("Pretraži")}>
            <Icon name="search" />
          </button>
          <label htmlFor={`${prefix}-query`} className={styles.srOnly}>
            {t("Naziv ili usluga")}
          </label>
          <input
            id={`${prefix}-query`}
            name="q"
            type="search"
            defaultValue={query}
            maxLength={120}
            placeholder={start ? t("Traži djelatnost, uslugu ili grad") : t("Naziv ili usluga")}
          />
        </div>
        <button
          type="button"
          className={styles.filterToggle}
          aria-controls={`${prefix}-filters`}
          aria-expanded={filtersOpen}
          aria-haspopup="dialog"
          aria-label={`${t("Filteri")}${appliedFilters > 0 ? ` (${appliedFilters})` : ""}`}
          onClick={() => openFilters()}
        >
          <Icon name="sliders" />
          {appliedFilters > 0 && <span aria-hidden="true">{appliedFilters}</span>}
        </button>
        {!start && (
          <Link className={styles.mapButton} href={mapHref} prefetch={false} aria-label={t("Mapa")}>
            <MapIcon />
          </Link>
        )}
      </div>
      {start && (
        <div className={styles.where}>
          <span>{[t("Svi gradovi"), start.count].filter(Boolean).join(" · ")}</span>
          <button type="button" onClick={() => openFilters(true)}>
            {t("Promijeni grad")}
          </button>
        </div>
      )}
      <div className={styles.chips}>
        {/* As drawn: the categories first, "Sve" on while none is chosen. */}
        <Link
          className={styles.chip}
          href={categoryHref("")}
          prefetch={false}
          aria-current={!categoryId ? "true" : undefined}
          data-on={!categoryId || undefined}
        >
          {t("Sve")}
        </Link>
        {topCategories.map((item) => (
          <Link
            key={item.id}
            className={styles.chip}
            href={categoryHref(item.id)}
            prefetch={false}
            aria-current={categoryId === item.id ? "true" : undefined}
            data-on={categoryId === item.id || undefined}
          >
            <CategoryMark name={item.name} size="sm" />
            {t(item.name)}
          </Link>
        ))}
        <button
          type="button"
          className={`${styles.chip} ${styles.cityFilter}`}
          data-active={Boolean(city) || undefined}
          onClick={() => openFilters(true)}
        >
          <Icon name="pin" />
          <span dir="auto">{city || t("Grad")}</span>
        </button>
        {(sisterChip || sisterLed) && (
          <Link
            className={styles.chip}
            href={sisterHref}
            prefetch={false}
            aria-current={sisterLed ? "true" : undefined}
            data-on={sisterLed || undefined}
          >
            <Icon name="sister" />
            {t("Vlasnica je sestra")}
          </Link>
        )}
        <Link
          className={styles.chip}
          href={womenHref}
          prefetch={false}
          aria-current={womenOnly ? "true" : undefined}
          data-on={womenOnly || undefined}
        >
          {t("Za žene")}
        </Link>
        <Link
          className={styles.chip}
          href={openNowHref}
          prefetch={false}
          aria-current={openNow ? "true" : undefined}
          data-on={openNow || undefined}
        >
          {t("Otvoreno sada")}
        </Link>
      </div>
      {/* The filters come up as a sheet from below (drawing "search"); a card on a wide screen. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: the press lands only on the backdrop; Escape is the dialog's own way out. */}
      <dialog
        ref={sheet}
        id={`${prefix}-filters`}
        className={`${sheetStyles.sheet} ${styles.sheet}`}
        aria-labelledby={`${prefix}-filters-title`}
        onClose={() => setFiltersOpen(false)}
        onClick={(event) => {
          // A press beside the sheet lands on the dialog itself, on its backdrop.
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className={styles.sheetBody}>
          <span className={styles.grab} aria-hidden="true" />
          <div className={styles.sheetBar}>
            <button
              type="button"
              onClick={() => {
                setCategory("");
                setSubcategory("");
                if (cityField.current) cityField.current.value = "";
              }}
            >
              {t("Poništi")}
            </button>
            <h2 id={`${prefix}-filters-title`}>{t("Filteri")}</h2>
            <button type="submit" data-strong="">
              {t("Gotovo")}
            </button>
          </div>
          <label htmlFor={`${prefix}-city`} className={styles.groupTitle}>
            {t("Grad ili mjesto")}
          </label>
          <div className={styles.sheetField}>
            <Icon name="pin" />
            <input
              ref={cityField}
              id={`${prefix}-city`}
              name="mjesto"
              defaultValue={city}
              maxLength={100}
              placeholder={t("Npr. Tuzla")}
            />
          </div>
          <fieldset className={styles.options}>
            <legend className={styles.groupTitle}>{t("Kategorija")}</legend>
            <div>
              {[
                { id: "", name: t("Sve kategorije") },
                ...topCategories.map((item) => ({ id: item.id, name: t(item.name) })),
              ].map((item) => (
                <label key={item.id || "all"}>
                  <input
                    type="radio"
                    name="categoryId"
                    value={item.id}
                    checked={category === item.id}
                    onChange={() => {
                      setCategory(item.id);
                      setSubcategory("");
                    }}
                  />
                  <span>{item.name}</span>
                  <Icon name="check" />
                </label>
              ))}
            </div>
          </fieldset>
          {children.length > 0 && (
            <fieldset className={styles.options}>
              <legend className={styles.groupTitle}>{t("Podkategorija")}</legend>
              <div>
                {[
                  { id: "", name: t("Sve podkategorije") },
                  ...children.map((item) => ({ id: item.id, name: t(item.name) })),
                ].map((item) => (
                  <label key={item.id || "all"}>
                    <input
                      type="radio"
                      name="subcategoryId"
                      value={item.id}
                      checked={subcategory === item.id}
                      onChange={() => setSubcategory(item.id)}
                    />
                    <span>{item.name}</span>
                    <Icon name="check" />
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <button type="submit" className={styles.apply}>
            {t("Prikaži djelatnosti")}
          </button>
        </div>
      </dialog>
    </Form>
  );
}
