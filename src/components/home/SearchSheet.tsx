"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { directorySearchSuffix } from "../../lib/directory-navigation";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { Icon, type IconName } from "../Icon";
import { useT } from "../i18n/LocaleProvider";
import styles from "./search-sheet.module.css";

export type SearchSheetCategory = {
  id: string;
  label: string;
  icon: IconName;
  /** The `.kat-*` class of its colour family, or an empty string. */
  tone: string;
  /** Published businesses in it, when the count could be read. */
  count: number | null;
};
export type SearchSheetPlace = { name: string; count: number };
export type SearchSheetValue = {
  q: string;
  categoryId: string;
  place: string;
  openNow: boolean;
};
type Section = "sta" | "gdje" | "kada";

/**
 * The search of the fifth version (prototype v5, #pp): the pill on Istraži, or the title pill
 * over the results, opens a screen of its own with three cards, Šta, Gdje and Kada, one open at
 * a time. The screen grows out of the pill and shrinks back into it; with reduced motion it only
 * fades. "Traži" opens the results with what was chosen. Only what the search can answer is
 * offered: a word or a main category, a place from the published businesses, and "Otvoreno
 * sada" (the prototype's "Danas", "Sutra" and "Ovaj vikend" need free-slot search, which the
 * server does not have yet).
 */
/** The pill's place on the screen, as the sheet's clip at the start and the end. */
function pillInset(pill: HTMLElement | null) {
  const box = pill?.getBoundingClientRect();
  if (!box) return null;
  return `inset(${box.top}px ${window.innerWidth - box.right}px ${window.innerHeight - box.bottom}px ${box.left}px round 30px)`;
}

export function SearchSheet({
  categories,
  places,
  initial,
  keep,
  triggerClassName,
  triggerLabel,
  children,
}: {
  categories: readonly SearchSheetCategory[];
  places: readonly SearchSheetPlace[];
  initial?: Partial<SearchSheetValue>;
  /** Filters of the results that the sheet does not show and keeps (e.g. `zene`, `sestre`). */
  keep?: Record<string, string>;
  triggerClassName?: string;
  /** The trigger's spoken name where its text alone does not say it opens the search. */
  triggerLabel?: string;
  children: ReactNode;
}) {
  const t = useT();
  const router = useRouter();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);
  const start: SearchSheetValue = {
    q: initial?.q ?? "",
    categoryId: initial?.categoryId ?? "",
    place: initial?.place ?? "",
    openNow: initial?.openNow ?? false,
  };
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<Section>("sta");
  const [value, setValue] = useState<SearchSheetValue>(start);
  const [placeText, setPlaceText] = useState("");

  const still = () =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const easing = (name: string, fallback: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

  const openSheet = () => {
    const sheet = dialog.current;
    if (!sheet || sheet.open) return;
    setValue({
      q: initial?.q ?? "",
      categoryId: initial?.categoryId ?? "",
      place: initial?.place ?? "",
      openNow: initial?.openNow ?? false,
    });
    setPlaceText("");
    setSection("sta");
    setOpen(true);
    sheet.showModal();
    const from = pillInset(trigger.current);
    if (!still() && from && sheet.animate) {
      sheet.animate([{ clipPath: from }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], {
        duration: 440,
        easing: easing("--ease-drawer", "cubic-bezier(0.32, 0.72, 0, 1)"),
      });
      sheet.querySelectorAll<HTMLElement>("[data-sheet-part]").forEach((part, index) => {
        part.animate(
          [
            { opacity: 0, transform: "translateY(-12px) scale(0.98)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: 360,
            delay: 60 + index * 40,
            easing: easing("--ease-out", "cubic-bezier(0.23, 1, 0.32, 1)"),
            fill: "backwards",
          },
        );
      });
    } else if (sheet.animate) {
      sheet.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "linear" });
    }
  };

  const closeSheet = useCallback((then?: () => void) => {
    const sheet = dialog.current;
    if (!sheet?.open || closing.current) return;
    const finish = () => {
      closing.current = false;
      sheet.close();
      setOpen(false);
      if (then) then();
      else trigger.current?.focus({ preventScroll: true });
    };
    if (then || !sheet.animate) return finish();
    closing.current = true;
    const to = pillInset(trigger.current);
    const quiet =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !to ||
      !trigger.current?.checkVisibility?.();
    const motion = quiet
      ? sheet.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "linear" })
      : sheet.animate([{ clipPath: "inset(0px 0px 0px 0px round 0px)" }, { clipPath: to }], {
          duration: 380,
          easing:
            getComputedStyle(document.documentElement).getPropertyValue("--ease-drawer").trim() ||
            "cubic-bezier(0.32, 0.72, 0, 1)",
        });
    motion.onfinish = finish;
    motion.oncancel = finish;
  }, []);

  // Escape closes with the same motion; the browser's own close would cut it.
  useEffect(() => {
    const sheet = dialog.current;
    if (!sheet) return;
    const cancel = (event: Event) => {
      event.preventDefault();
      closeSheet();
    };
    sheet.addEventListener("cancel", cancel);
    return () => sheet.removeEventListener("cancel", cancel);
  }, [closeSheet]);

  // The open card's heading takes the focus, as in the prototype.
  useEffect(() => {
    if (!open) return;
    dialog.current?.querySelector<HTMLElement>(`#${CSS.escape(`${id}-${section}`)}`)?.focus({
      preventScroll: true,
    });
  }, [open, section, id]);

  const search = () => {
    const query = value.q.trim();
    const href = `/pretraga${directorySearchSuffix({
      ...keep,
      ...(query ? { q: query } : {}),
      ...(value.categoryId && !query ? { categoryId: value.categoryId } : {}),
      ...(value.place ? { mjesto: value.place } : {}),
      ...(value.openNow ? { otvoreno: "1" } : {}),
    })}`;
    closeSheet(() => router.push(href));
  };

  const word = value.q.trim();
  const chosen = categories.find((category) => category.id === value.categoryId);
  const folded = word.toLocaleLowerCase();
  const shownCategories = categories.filter(
    (category) => !folded || t(category.label).toLocaleLowerCase().includes(folded),
  );
  const placeQuery = placeText.trim().toLocaleLowerCase();
  const shownPlaces = places.filter(
    (place) => !placeQuery || place.name.toLocaleLowerCase().includes(placeQuery),
  );
  const what = word ? `„${word}”` : chosen ? t(chosen.label) : t("Bilo šta");
  const where = value.place || t("Bilo gdje");
  const when = value.openNow ? t("Otvoreno sada") : t("Bilo kad");
  const count = (n: number) =>
    t(
      bosnianForm(
        n,
        msg("{count} djelatnost"),
        msg("{count} djelatnosti"),
        msg("{count} djelatnosti"),
      ),
      {
        count: n,
      },
    );

  function card(key: Section, title: string, summary: string, body: ReactNode) {
    return (
      <section className={styles.card} data-sheet-part="">
        {section === key ? (
          <div className={styles.cardOpen}>
            <h3 id={`${id}-${key}`} tabIndex={-1}>
              {title}
            </h3>
            {body}
          </div>
        ) : (
          <button
            type="button"
            className={styles.cardRow}
            aria-expanded="false"
            onClick={() => setSection(key)}
          >
            <span>{title}</span>
            <strong dir="auto">{summary}</strong>
          </button>
        )}
      </section>
    );
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={triggerClassName}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={`${id}-sheet`}
        aria-label={triggerLabel}
        data-design="search-trigger"
        onClick={openSheet}
      >
        {children}
      </button>
      <dialog
        ref={dialog}
        id={`${id}-sheet`}
        className={styles.sheet}
        aria-labelledby={`${id}-title`}
        onKeyDown={(event) => {
          if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
            event.preventDefault();
            search();
          }
        }}
      >
        {
          <div className={styles.frame}>
            <div className={styles.top} data-sheet-part="">
              <h2 id={`${id}-title`}>{t("Pretraga")}</h2>
              <button
                type="button"
                className={styles.round}
                aria-label={t("Zatvori pretragu")}
                onClick={() => closeSheet()}
              >
                <Icon name="close" />
              </button>
            </div>
            <div className={styles.cards}>
              {card(
                "sta",
                t("Šta tražiš?"),
                what,
                <>
                  <label className={styles.field}>
                    <span className={styles.srOnly}>{t("Djelatnost, usluga ili ime")}</span>
                    <Icon name="search" />
                    <input
                      type="search"
                      enterKeyHint="search"
                      autoComplete="off"
                      maxLength={120}
                      placeholder={t("Djelatnost, usluga ili ime")}
                      value={value.q}
                      onChange={(event) => {
                        const q = event.target.value;
                        setValue((current) => ({
                          ...current,
                          q,
                          categoryId: q.trim() ? "" : current.categoryId,
                        }));
                      }}
                    />
                  </label>
                  <div className={styles.choices}>
                    {shownCategories.map((category) => (
                      <button
                        key={category.id}
                        type="button"
                        className={`${styles.choice} ${category.tone}`}
                        aria-pressed={value.categoryId === category.id}
                        onClick={() => {
                          setValue((current) => ({
                            ...current,
                            q: "",
                            categoryId: current.categoryId === category.id ? "" : category.id,
                          }));
                          setSection("gdje");
                        }}
                      >
                        <span className={styles.choiceIcon} aria-hidden="true">
                          <Icon name={category.icon} />
                        </span>
                        <span>
                          <strong>{t(category.label)}</strong>
                          {category.count !== null && <small>{count(category.count)}</small>}
                        </span>
                      </button>
                    ))}
                    {!folded ? (
                      <Link className={styles.choice} href="/kategorije" prefetch={false}>
                        <span className={styles.choiceIcon} aria-hidden="true">
                          <Icon name="grid" />
                        </span>
                        <span>
                          <strong>{t("Sve kategorije")}</strong>
                          <small>{t("Pogledaj sve na jednom mjestu")}</small>
                        </span>
                      </Link>
                    ) : (
                      !shownCategories.length && (
                        <p className={styles.hint}>
                          {t("Dodirni „Traži” da potražiš „{q}” u imenima i uslugama.", {
                            q: word,
                          })}
                        </p>
                      )
                    )}
                  </div>
                </>,
              )}
              {card(
                "gdje",
                t("Gdje?"),
                where,
                <>
                  <label className={styles.field}>
                    <span className={styles.srOnly}>{t("Grad ili mjesto")}</span>
                    <Icon name="search" />
                    <input
                      type="search"
                      autoComplete="address-level2"
                      maxLength={100}
                      placeholder={t("Grad ili mjesto")}
                      value={placeText}
                      onChange={(event) => setPlaceText(event.target.value)}
                    />
                  </label>
                  <div className={styles.choices}>
                    {!placeQuery && (
                      <button
                        type="button"
                        className={styles.choice}
                        aria-pressed={!value.place}
                        onClick={() => {
                          setValue((current) => ({ ...current, place: "" }));
                          setSection("kada");
                        }}
                      >
                        <span className={styles.choiceIcon} aria-hidden="true">
                          <Icon name="globe" />
                        </span>
                        <span>
                          <strong>{t("Bilo gdje")}</strong>
                          <small>{t("Sva mjesta")}</small>
                        </span>
                      </button>
                    )}
                    {shownPlaces.map((place) => (
                      <button
                        key={place.name}
                        type="button"
                        className={styles.choice}
                        aria-pressed={value.place === place.name}
                        onClick={() => {
                          setValue((current) => ({ ...current, place: place.name }));
                          setSection("kada");
                        }}
                      >
                        <span className={styles.choiceIcon} aria-hidden="true">
                          <Icon name="pin" />
                        </span>
                        <span>
                          <strong dir="auto">{place.name}</strong>
                          <small>{count(place.count)}</small>
                        </span>
                      </button>
                    ))}
                    {placeQuery && (
                      // A place none of the businesses names yet is searched as typed.
                      <button
                        type="button"
                        className={styles.choice}
                        aria-pressed={value.place === placeText.trim()}
                        onClick={() => {
                          setValue((current) => ({ ...current, place: placeText.trim() }));
                          setSection("kada");
                        }}
                      >
                        <span className={styles.choiceIcon} aria-hidden="true">
                          <Icon name="search" />
                        </span>
                        <span>
                          <strong dir="auto">{placeText.trim()}</strong>
                          <small>{t("Traži u ovom mjestu")}</small>
                        </span>
                      </button>
                    )}
                  </div>
                </>,
              )}
              {card(
                "kada",
                t("Kada?"),
                when,
                <fieldset className={styles.chips}>
                  <legend className={styles.srOnly}>{t("Kada?")}</legend>
                  {(
                    [
                      [false, t("Bilo kad")],
                      [true, t("Otvoreno sada")],
                    ] as const
                  ).map(([openNow, label]) => (
                    <button
                      key={label}
                      type="button"
                      className={styles.chip}
                      aria-pressed={value.openNow === openNow}
                      onClick={() => setValue((current) => ({ ...current, openNow }))}
                    >
                      {label}
                    </button>
                  ))}
                </fieldset>,
              )}
            </div>
            <div className={styles.bottom} data-sheet-part="">
              <button
                type="button"
                className={styles.clear}
                onClick={() => {
                  setValue({ q: "", categoryId: "", place: "", openNow: false });
                  setPlaceText("");
                  setSection("sta");
                }}
              >
                {t("Očisti sve")}
              </button>
              <button type="button" className="button button-primary" onClick={search}>
                <Icon name="search" />
                {t("Traži")}
              </button>
            </div>
          </div>
        }
      </dialog>
    </>
  );
}
