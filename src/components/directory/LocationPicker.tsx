"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  type BusinessLocationResult,
  isLocationPoint,
  type LocationPoint,
} from "../../lib/business-location";
import { addressAtPoint, searchLocations } from "../../lib/geocoding";
import { googlePlaceApi } from "../../lib/google-places";
import {
  areaToShow,
  type Bounds,
  createPlaceSearch,
  nextActiveOption,
  type PlaceSearch,
  type PlaceSuggestion,
  suggestMinLength,
} from "../../lib/place-search";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { LocationMap } from "./LocationMap";
import styles from "./location.module.css";

export type LocationSelection = {
  point: LocationPoint | null;
  address?: Pick<BusinessLocationResult, "addressLine" | "city" | "countryCode">;
  /**
   * "search": the person chose this place from the suggestions, so its address is taken.
   * "point": the address was looked up for a position (GPS or a pin), so a typed address is kept
   * and the found one only offered (lib/business-location.ts, addressAfterLocate).
   */
  source?: "search" | "point";
};

/**
 * Where a business is: a search that offers businesses, addresses, cities and countries while
 * the person types (Google; the older address search when Google is off), the device's own
 * position, or a touch on the map. A chosen suggestion puts the marker on its place at once;
 * the marker can still be dragged and the map touched.
 */
export function LocationPicker({
  value,
  disabled,
  country,
  onChange,
  onPending,
  onMapUnavailable,
  search,
  framed = false,
}: {
  value: LocationPoint | null;
  disabled: boolean;
  /** The business's country, when known: suggestions lean to it without being held to it. */
  country?: string | null;
  onChange: (selection: LocationSelection) => void;
  onPending: (pending: boolean) => void;
  onMapUnavailable?: (unavailable: boolean) => void;
  /** For the local preview and tests only: a search that asks nobody. */
  search?: PlaceSearch;
  /** In the add flow the search stands in a frame with its label, like the other fields. */
  framed?: boolean;
}) {
  const { t, locale } = useI18n();
  const id = useId();
  const [places] = useState(
    () =>
      search ??
      createPlaceSearch({
        google: () => googlePlaceApi(locale),
        photon: { search: searchLocations, reverse: addressAtPoint },
      }),
  );
  const [query, setQuery] = useState("");
  const [candidate, setCandidate] = useState<LocationPoint | null>(value);
  const [fit, setFit] = useState<Bounds | null>(null);
  const [items, setItems] = useState<PlaceSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [phase, setPhase] = useState<"idle" | "choose" | "gps" | "reverse">("idle");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingPin, setPendingPin] = useState(false);
  const requests = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const alive = useRef(true);
  const change = useRef(onChange);
  change.current = onChange;
  const pending = useRef(onPending);
  pending.current = onPending;
  const inFlight = useRef(false);
  const pinPending = useRef(false);
  const view = useRef<Bounds | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      revision.current++;
      requests.current?.abort();
      places.cancel();
      pending.current(false);
    };
  }, [places]);
  function begin(next: typeof phase) {
    if (inFlight.current || disabled) return null;
    inFlight.current = true;
    requests.current?.abort();
    places.cancel();
    const controller = new AbortController();
    requests.current = controller;
    const current = ++revision.current;
    setPhase(next);
    setItems([]);
    setOpen(false);
    setActive(-1);
    setError("");
    setNotice("");
    pending.current(true);
    return { controller, current };
  }
  function finish(current: number) {
    if (alive.current && current === revision.current) {
      inFlight.current = false;
      setPhase("idle");
      pending.current(pinPending.current);
    }
  }
  /** Suggestions for what is typed; `now` skips the pause (Enter, the search button). */
  async function suggest(text: string, now = false) {
    setError("");
    setNotice("");
    if (text.trim().length < suggestMinLength) {
      places.cancel();
      setItems([]);
      setOpen(false);
      setActive(-1);
      if (now) setError(t("Upiši barem dva znaka."));
      return;
    }
    try {
      const found = await places.suggest(text, { bias: view.current, country }, now);
      if (found === null || !alive.current || inFlight.current) return;
      setItems(found);
      setActive(-1);
      setOpen(found.length > 0);
      if (!found.length) setNotice(t("Nema rezultata. Pokušaj adresu ili označi mjesto na karti."));
    } catch {
      if (!alive.current || inFlight.current) return;
      setItems([]);
      setOpen(false);
      setError(t("Pretraga trenutno nije dostupna. Koristi GPS ili označi mjesto na karti."));
    }
  }
  async function choose(item: PlaceSuggestion) {
    const task = begin("choose");
    if (!task) return;
    try {
      const place = await places.choose(item.id);
      if (!alive.current || task.current !== revision.current) return;
      pinPending.current = false;
      setFit(areaToShow(place.viewport));
      setCandidate(place.point);
      setPendingPin(false);
      setQuery(place.label);
      setNotice(t("Lokacija je odabrana."));
      change.current({
        point: place.point,
        address: {
          addressLine: place.addressLine,
          city: place.city,
          countryCode: place.countryCode,
        },
        source: "search",
      });
    } catch {
      if (alive.current && task.current === revision.current)
        setError(t("Mjesto nije učitano. Odaberi ga ponovo ili označi na karti."));
    } finally {
      finish(task.current);
    }
  }
  async function commitPoint(point: LocationPoint, fromGps = false) {
    const task = begin(fromGps ? "gps" : "reverse");
    if (!task) return;
    pinPending.current = false;
    setFit(null);
    setCandidate(point);
    setPendingPin(false);
    try {
      const address = await places.reverse(point, task.controller.signal);
      if (!alive.current || task.current !== revision.current) return;
      // The exact GPS/pin remains authoritative. The nearest feature supplies text only.
      change.current({
        point,
        address: {
          addressLine: address?.addressLine ?? null,
          city: address?.city ?? null,
          countryCode: address?.countryCode ?? null,
        },
        source: "point",
      });
      setNotice(
        address
          ? t("Lokacija je odabrana. Provjeri adresu ispod.")
          : t("Lokacija je odabrana. Adresu možeš dopuniti ispod."),
      );
    } catch {
      if (alive.current && task.current === revision.current) {
        change.current({
          point,
          address: { addressLine: null, city: null, countryCode: null },
          source: "point",
        });
        setNotice(t("Lokacija je odabrana. Adresu možeš dopuniti ispod."));
      }
    } finally {
      finish(task.current);
    }
  }
  function locate() {
    const task = begin("gps");
    if (!task) return;
    if (!navigator.geolocation) {
      setError(t("GPS nije podržan. Odaberi mjesto na karti ili putem pretrage."));
      finish(task.current);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!alive.current || task.current !== revision.current) return;
        const point = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        };
        finish(task.current);
        if (!isLocationPoint(point)) {
          setError(t("Lokacija nije dostupna. Pokušaj ponovo."));
          return;
        }
        void commitPoint(point, true);
      },
      (failure) => {
        if (!alive.current || task.current !== revision.current) return;
        setError(
          failure.code === 1
            ? t(
                "Pristup lokaciji nije dozvoljen. Uključi ga u pregledniku ili odaberi mjesto na karti.",
              )
            : t("Lokacija nije dostupna. Pokušaj ponovo ili koristi pretragu."),
        );
        finish(task.current);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  }
  const locked = disabled || phase !== "idle";
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const shown = open && items.length > 0;
  return (
    <section className={styles.picker} aria-label={t("Odaberi lokaciju djelatnosti")}>
      <button type="button" className={styles.gps} disabled={locked} onClick={locate}>
        <Icon name="pin" />
        {phase === "gps" ? t("Pronalazim lokaciju…") : t("Koristi moju lokaciju")}
      </button>
      <div className={styles.search} data-framed={framed || undefined}>
        <label htmlFor={id}>{t("Adresa ili naziv firme")}</label>
        <div>
          <input
            id={id}
            role="combobox"
            aria-expanded={shown}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={shown && active >= 0 ? optionId(active) : undefined}
            autoComplete="off"
            value={query}
            maxLength={160}
            placeholder={t("Naziv, ulica ili grad")}
            disabled={locked}
            onChange={(event) => {
              setQuery(event.target.value);
              void suggest(event.target.value);
            }}
            onFocus={() => setOpen(items.length > 0)}
            onBlur={() => setOpen(false)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                const item = shown ? items[active] : undefined;
                if (item) void choose(item);
                else void suggest(query, true);
              } else if (event.key === "Escape") {
                if (shown) event.preventDefault();
                setOpen(false);
                setActive(-1);
              } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                if (!items.length) return;
                event.preventDefault();
                setOpen(true);
                setActive(nextActiveOption(shown ? active : -1, items.length, event.key));
              } else if (shown && (event.key === "Home" || event.key === "End") && active >= 0) {
                event.preventDefault();
                setActive(nextActiveOption(active, items.length, event.key));
              }
            }}
          />
          <button
            type="button"
            disabled={locked}
            onClick={() => void suggest(query, true)}
            aria-label={t("Pretraži lokacije")}
          >
            <Icon name="search" />
          </button>
        </div>
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={t("Prijedlozi mjesta")}
        className={styles.results}
        hidden={!shown}
      >
        {items.map((item, index) => (
          <div
            key={item.id}
            className={styles.option}
            id={optionId(index)}
            role="option"
            tabIndex={-1}
            aria-selected={index === active}
            data-active={index === active ? "" : undefined}
            // The field keeps the focus, so the list stays open until the choice is made.
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => void choose(item)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void choose(item);
            }}
          >
            <Icon name="pin" />
            <span>
              <b dir="auto">{item.main}</b>
              {item.secondary && <small dir="auto">{item.secondary}</small>}
            </span>
          </div>
        ))}
      </div>
      <p className={styles.count} role="status">
        {shown &&
          t("Prijedloga: {count}. Biraj strelicama i tipkom Enter.", { count: items.length })}
      </p>
      {phase === "choose" && (
        <p role="status" className={styles.notice}>
          {t("Učitavam mjesto…")}
        </p>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      <LocationMap
        point={candidate}
        fit={fit}
        onUnavailable={onMapUnavailable}
        onBounds={(bounds) => {
          view.current = bounds;
        }}
        disabled={locked}
        onPoint={(point) => {
          pinPending.current = true;
          setFit(null);
          setCandidate(point);
          setPendingPin(true);
          pending.current(true);
          setNotice("");
          setError("");
        }}
      />
      {pendingPin && candidate && (
        <button
          type="button"
          className={styles.confirm}
          disabled={locked}
          onClick={() => void commitPoint(candidate)}
        >
          {t("Koristi označeno mjesto")}
        </button>
      )}
      {phase === "reverse" && (
        <p role="status" className={styles.notice}>
          {t("Prepoznajem adresu…")}
        </p>
      )}
      <div className={styles.footer}>
        <span>
          {pendingPin
            ? t("Potvrdi označeno mjesto.")
            : value
              ? t("Lokacija je postavljena.")
              : t("Dodirni kartu za odabir mjesta.")}
        </span>
        {value && !pendingPin && (
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              setCandidate(null);
              setFit(null);
              setItems([]);
              setOpen(false);
              setNotice("");
              change.current({ point: null });
            }}
          >
            {t("Ukloni")}
          </button>
        )}
      </div>
      <small className={styles.credit}>
        {t(
          "Upit i odabrana tačka šalju se Googleu, koji prikazuje i mapu. Ako Google nije dostupan, adresu traži",
        )}{" "}
        <a href="https://photon.komoot.io/" target="_blank" rel="noreferrer">
          Photon
        </a>
        .
      </small>
    </section>
  );
}
