"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  cityPins,
  countryFrameMargin,
  countryKey,
  countryPins,
  distanceLabel,
  groupSplitZoom,
  type MapBounds,
  type MapCity,
  type MapCountry,
  type MapFilters,
  type MapPin,
  mapFilterCount,
  mapMarkers,
  moveIntoRoom,
  noMapFilters,
  pinMatches,
  pinPasses,
  pointBounds,
  worldPixel,
} from "../../lib/business-map";
import { distanceMetres } from "../../lib/device-location";
import { streetsFromZoom } from "../../lib/google-maps";
import { categoryIcon } from "../../lib/home";
import { bosnianForm, msg } from "../../lib/i18n/translate";
import { prefersReducedMotion, sheetOutMs } from "../../lib/motion";
import { localNumber } from "../../lib/number-format";
import { countryLabel } from "../../lib/people";
import { safeBusinessImage, sizedBusinessImage } from "../../lib/public-business";
import { isPlainClick } from "../../lib/view-transition";
import { AhiMark } from "../AhiMark";
import { BusinessHours, BusinessOpenStatus } from "../directory/BusinessDetails";
import {
  FilterChoices,
  FilterFoot,
  FilterSection,
  FilterSwitch,
  filterSheet,
} from "../directory/FilterSheet";
import { FavoriteButton } from "../favorites/FavoriteButton";
import { categoryToneClass } from "../home/category-tone";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { useDeviceLocation } from "../location/DeviceLocation";
import { useLingering } from "../ui/presence";
import { Sheet } from "../ui/Sheet";
import { VerificationBadge } from "../VerificationBadge";
import { OnMap } from "./OnMap";
import { useStyledMap } from "./useStyledMap";
import styles from "./world-map.module.css";

/** A city's circle grows with the root of its number of businesses, as on the drawing. */
function bubbleSize(count: number) {
  return Math.round(Math.min(64, 26.2 + 3.35 * Math.sqrt(count)));
}
/** How many cities carry their name under the circle; more would cover the map in words. */
const namedCities = 5;
/** The list under the country shows this many businesses; the map shows them all. */
const listedBusinesses = 40;
/** Room the fitted pins keep clear of the bars over the map, in pixels. */
const countryRoom = { top: 84, right: 44, bottom: 40, left: 44 };
const streetRoom = { top: 150, right: 56, bottom: 250, left: 56 };
/** On a wide screen the sheet is a panel on the left, and the pins keep clear of that instead. */
function room(kind: "country" | "streets") {
  const base = kind === "country" ? countryRoom : streetRoom;
  return window.matchMedia("(min-width: 900px)").matches
    ? { top: 84, right: 56, bottom: 56, left: 440 }
    : base;
}

/** The chosen pin also keeps its head, its name under it and the card at the foot in view. */
function chosenRoom() {
  const base = room("streets");
  return {
    top: base.top + 60,
    right: base.right + 48,
    bottom: base.bottom + 44,
    left: base.left + 48,
  };
}

/** Verified first, then by rating, then by name: the order of every list of businesses here. */
function sortedPins(from: MapPin[]) {
  return [...from].sort(
    (a, b) =>
      Number(b.verified) - Number(a.verified) ||
      (b.rating ?? 0) - (a.rating ?? 0) ||
      a.title.localeCompare(b.title, "bs"),
  );
}

function photo(src: string | null) {
  return src ? safeBusinessImage({ src, alt: "" }) : undefined;
}

function within(pin: MapPin, box: MapBounds) {
  const tall = (box.north - box.south) * 0.2;
  const wide = (box.east - box.west) * 0.2;
  const east = box.east + wide;
  const west = box.west - wide;
  const inLatitude = pin.latitude <= box.north + tall && pin.latitude >= box.south - tall;
  // A view across the date line has its west edge east of its east edge.
  const inLongitude =
    west <= east
      ? pin.longitude >= west && pin.longitude <= east
      : pin.longitude >= west || pin.longitude <= east;
  return inLatitude && inLongitude;
}

/**
 * The Google map under the globe: a country with a circle for each of its cities, then the
 * streets of a city with a pin for every business. The map is made once and keeps its place
 * while the person moves between a country and its cities.
 */
export function MapPlaces({
  pins,
  country,
  city,
  streets,
  selected: linked,
  onWorld,
  onCountry,
  onCity,
}: {
  pins: MapPin[];
  /** The country in the address; null while the globe is in front. */
  country: MapCountry | null;
  city: MapCity | null;
  /** True when the address asks for the streets, with or without a known city. */
  streets: boolean;
  /** The business a link asked to show. */
  selected: string | null;
  onWorld: () => void;
  onCountry: (country: MapCountry) => void;
  onCity: (country: MapCountry, city: string) => void;
}) {
  const { t, locale } = useI18n();
  // The last country stays drawn while the screen returns to the globe.
  const [kept, setKept] = useState(country);
  useEffect(() => {
    if (country) setKept(country);
  }, [country]);
  const shown = country ?? kept;

  const target = useRef<HTMLDivElement>(null);
  const [start] = useState(() => ({
    lat: shown?.latitude ?? 44.1,
    lng: shown?.longitude ?? 17.8,
  }));
  const { state, map, maps } = useStyledMap(target, {
    centre: start,
    zoom: 6,
    kind: "auto",
    minZoom: 3,
  });
  const location = useDeviceLocation({ active: true });
  const [zoom, setZoom] = useState(6);
  const [box, setBox] = useState<MapBounds | null>(null);
  const [selected, setSelected] = useState(linked);
  const [query, setQuery] = useState("");
  // What the map shows of the place: one category, and the two switches the search has too.
  const [filters, setFilters] = useState<MapFilters>(noMapFilters);
  const { category } = filters;
  const setCategory = (next: string | null) => setFilters((last) => ({ ...last, category: next }));
  // The filters' sheet holds its own choices until "Prikaži".
  const [sheet, setSheet] = useState<{ open: boolean; draft: MapFilters }>({
    open: false,
    draft: noMapFilters,
  });
  // "Otvoreno sada" is read on the clock, minute by minute, while it is on.
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (!filters.openNow) return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [filters.openNow]);
  const [chip, setChip] = useState<string | null>(null);
  // The streets' head is a pill with the place and its number until the person searches.
  const [searching, setSearching] = useState(false);
  // The list at the foot of the streets: its head alone, or pulled up over the map.
  const [listUp, setListUp] = useState(false);
  const listHead = useRef<HTMLButtonElement>(null);
  const pressed = useRef(0);
  const wantMe = useRef(false);

  const key = shown ? countryKey(shown.code) : null;
  const inCountry = useMemo(() => (key ? countryPins(pins, key) : []), [pins, key]);
  const cityName = city?.name ?? null;
  const inCity = useMemo(
    () => (cityName ? cityPins(inCountry, cityName) : []),
    [inCountry, cityName],
  );
  const chosen = selected ? (pins.find((pin) => pin.id === selected) ?? null) : null;
  // Letting go of a business slides its card back down before it goes (AnimSheet s-card).
  const card = useLingering(chosen?.id ?? null, sheetOutMs);
  // "Uputstva" first lets the card slide away, then opens the way (AnimPutanja).
  const router = useRouter();
  const [departing, setDeparting] = useState<string | null>(null);
  // The week of the chosen business, in a sheet from the foot (AnimSheet).
  // The business stays in the sheet while it closes.
  const [hours, setHours] = useState<{ id: string; open: boolean } | null>(null);
  // A map kept while the way is open (and shown again on the way back) has its card again.
  useEffect(() => () => setDeparting(null), []);

  // A link to one business selects it; leaving the streets lets it go.
  useEffect(() => setSelected(linked), [linked]);
  useEffect(() => {
    if (!streets) {
      setSelected(null);
      setQuery("");
      setFilters(noMapFilters);
      setSearching(false);
      setListUp(false);
    }
  }, [streets]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new country starts with all of its cities.
  useEffect(() => setChip(null), [key]);

  useEffect(() => {
    if (!map) return;
    const read = () => {
      setZoom(map.getZoom() ?? 6);
      const bounds = map.getBounds();
      if (!bounds) return;
      const north = bounds.getNorthEast();
      const south = bounds.getSouthWest();
      setBox({ south: south.lat(), west: south.lng(), north: north.lat(), east: north.lng() });
    };
    const listeners = [
      map.addListener("idle", read),
      map.addListener("zoom_changed", () => setZoom(map.getZoom() ?? 6)),
      // A touch on the bare map lets go of the chosen business; a touch on a pin is not one.
      map.addListener("click", () => {
        if (performance.now() - pressed.current > 120) setSelected(null);
      }),
    ];
    return () => {
      for (const listener of listeners) listener.remove();
    };
  }, [map]);

  // Frame what the address names: the whole country, or the streets of the city or business.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the pins of a country or city change only with its name; a selection made by hand must not move the frame.
  useEffect(() => {
    if (!map || !country) return;
    if (!streets) {
      // Google refuses a lower limit above the upper one, even for a moment: widen first, then narrow.
      map.setOptions({ minZoom: 3 });
      map.setOptions({ maxZoom: streetsFromZoom - 1 });
      // One business, or one city, still shows the country round it and not a patch of land.
      const bounds = pointBounds(inCountry, countryFrameMargin);
      if (bounds) map.fitBounds(bounds, room("country"));
      return;
    }
    map.setOptions({ maxZoom: 21 });
    map.setOptions({ minZoom: streetsFromZoom });
    const one = linked ? pins.find((pin) => pin.id === linked) : null;
    const frame = one ? [one] : inCity.length ? inCity : inCountry;
    if (frame.length === 1 && frame[0]) {
      map.setCenter({ lat: frame[0].latitude, lng: frame[0].longitude });
      map.setZoom(16);
      return;
    }
    const bounds = pointBounds(frame);
    if (bounds) map.fitBounds(bounds, room("streets"));
  }, [map, key, streets, cityName, linked, Boolean(country)]);

  useEffect(() => {
    if (!map || !wantMe.current || !location.point) return;
    wantMe.current = false;
    map.panTo({ lat: location.point.latitude, lng: location.point.longitude });
  }, [map, location.point]);

  const filtered = useMemo(() => {
    const now = new Date(clock);
    return pins.filter((pin) => pinPasses(pin, filters, now) && pinMatches(pin, query));
  }, [pins, filters, clock, query]);
  // A business the search or a filter has hidden cannot stay chosen: its card would name a
  // pin that is not on the map.
  useEffect(() => {
    if (selected && !filtered.some((pin) => pin.id === selected)) setSelected(null);
  }, [filtered, selected]);
  const markers = useMemo(() => {
    if (!streets || !box) return [];
    const inView = filtered.filter((pin) => pin.id === selected || within(pin, box));
    return mapMarkers(inView, zoom, { keep: selected ?? undefined });
  }, [streets, box, filtered, zoom, selected]);
  // Every main category the place has, for the filters' sheet; the pills show the first six.
  const placeCategories = useMemo(
    () => [
      ...new Set(
        (inCity.length ? inCity : inCountry).flatMap((pin) => (pin.category ? [pin.category] : [])),
      ),
    ],
    [inCity, inCountry],
  );
  const categories = placeCategories.slice(0, 6);
  // The place the streets show, as the search and the category leave it: the pill's number and
  // the list at the foot. A city without a known name falls back to its country.
  const nearby = useMemo(() => {
    const now = new Date(clock);
    return sortedPins(
      (inCity.length ? inCity : inCountry).filter(
        (pin) => pinPasses(pin, filters, now) && pinMatches(pin, query),
      ),
    );
  }, [inCity, inCountry, filters, clock, query]);
  const listed = useMemo(() => {
    const from = chip ? cityPins(inCountry, chip) : inCountry;
    return sortedPins(from).slice(0, listedBusinesses);
  }, [inCountry, chip]);

  if (!shown) return null;
  const stage = streets ? "city" : "country";
  const name = shown.code ? countryLabel(shown.code, locale) || shown.name : t("Ostalo");
  const cities = shown.cities;
  const opens = chip ?? cities[0]?.name ?? "";
  const select = (id: string) => {
    pressed.current = performance.now();
    setSelected(id);
    // The chosen pin comes out from under the bars and the card, with its name whole.
    const pin = pins.find((item) => item.id === id);
    const centre = map?.getCenter();
    const view = target.current;
    if (!map || !pin || !centre || !view) return;
    const level = map.getZoom() ?? zoom;
    const at = worldPixel(pin.latitude, pin.longitude, level);
    const middle = worldPixel(centre.lat(), centre.lng(), level);
    const size = { width: view.clientWidth, height: view.clientHeight };
    const move = moveIntoRoom(
      { x: size.width / 2 + at.x - middle.x, y: size.height / 2 + at.y - middle.y },
      size,
      chosenRoom(),
    );
    if (move.x || move.y) map.panBy(move.x, move.y);
  };
  const rating = (value: number) =>
    localNumber(locale, value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cardPin = card.shown ? (pins.find((pin) => pin.id === card.shown) ?? null) : null;
  const cardPhoto = photo(cardPin?.image ?? null);
  const hoursPin = hours ? (pins.find((pin) => pin.id === hours.id) ?? null) : null;
  const knowsHours = (pin: MapPin) =>
    pin.details?.hours?.length === 7 && Boolean(pin.details.timezone);
  const applied = mapFilterCount(filters);
  const businesses = (count: number) =>
    t(
      bosnianForm(
        count,
        msg("{count} djelatnost"),
        msg("{count} djelatnosti"),
        msg("{count} djelatnosti"),
      ),
      { count },
    );
  const place = cityName ?? name;
  const showField = searching || query !== "";
  const row = (pin: MapPin) => {
    const image = photo(pin.image);
    return (
      <li key={pin.id}>
        <Link href={`/djelatnosti/${pin.id}`}>
          <span className={styles.listPhoto}>
            {image ? (
              <Image
                src={sizedBusinessImage(image.src, 160)}
                alt=""
                width={44}
                height={44}
                unoptimized
              />
            ) : (
              <AhiMark size={22} />
            )}
          </span>
          <span className={styles.listText}>
            <strong>
              <span dir="auto">{pin.title}</span>
              {pin.verified && <VerificationBadge kind="business" />}
            </strong>
            <span>
              {[pin.kind && t(pin.kind), pin.city, pin.rating !== null && rating(pin.rating)]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <Icon name="chevron" />
        </Link>
      </li>
    );
  };

  return (
    <div className={styles.places} data-stage={stage} inert={!country}>
      <div className={styles.map} data-state={state}>
        <div ref={target} className={styles.mapCanvas} />
        {state === "unavailable" && (
          <p className={styles.mapOff} role="status">
            {t("Mapa trenutno nije dostupna.")}
          </p>
        )}
      </div>

      {map &&
        maps &&
        !streets &&
        cities.map((item, index) => (
          <OnMap
            key={item.name}
            map={map}
            maps={maps}
            latitude={item.latitude}
            longitude={item.longitude}
            order={cities.length - index}
            onPress={() => onCity(shown, item.name)}
          >
            <button
              type="button"
              className={styles.bubble}
              style={{ width: bubbleSize(item.count), height: bubbleSize(item.count) }}
              aria-label={`${item.name}, ${t(
                bosnianForm(
                  item.count,
                  msg("{count} djelatnost"),
                  msg("{count} djelatnosti"),
                  msg("{count} djelatnosti"),
                ),
                { count: item.count },
              )}`}
            >
              {item.count}
              {index < namedCities && (
                <span className={styles.bubbleName} aria-hidden="true">
                  {item.name}
                </span>
              )}
            </button>
          </OnMap>
        ))}

      {map &&
        maps &&
        markers.map((marker) =>
          marker.type === "pin" ? (
            <OnMap
              key={marker.pin.id}
              map={map}
              maps={maps}
              latitude={marker.pin.latitude}
              longitude={marker.pin.longitude}
              order={marker.pin.id === selected ? 3 : 2}
              onPress={() => select(marker.pin.id)}
            >
              <button
                type="button"
                className={styles.pin}
                data-selected={marker.pin.id === selected || undefined}
                data-sponsored={marker.pin.sponsored || undefined}
                aria-pressed={marker.pin.id === selected}
                aria-label={
                  marker.pin.sponsored
                    ? `${marker.pin.title}, ${t("Sponzorisano")}`
                    : marker.pin.title
                }
              >
                <span className={styles.pinMark}>
                  <span className={styles.pinHead}>
                    <Icon name={categoryIcon(marker.pin.category ?? marker.pin.kind ?? "")} />
                    {marker.pin.verified && (
                      <span className={styles.pinCheck}>
                        <Icon name="check" />
                      </span>
                    )}
                  </span>
                  <span className={styles.pinTip} />
                </span>
                {marker.pin.id === selected && (
                  <span className={styles.pinName} aria-hidden="true">
                    {marker.pin.title}
                  </span>
                )}
              </button>
            </OnMap>
          ) : (
            <OnMap
              key={marker.id}
              map={map}
              maps={maps}
              latitude={marker.latitude}
              longitude={marker.longitude}
              order={1}
              onPress={() => {
                pressed.current = performance.now();
                // A press opens the group: closer, to where its businesses stand apart.
                const members = pins.filter((pin) => marker.ids.includes(pin.id));
                map.setZoom(groupSplitZoom(members, map.getZoom() ?? zoom));
                map.panTo({ lat: marker.latitude, lng: marker.longitude });
              }}
            >
              <button
                type="button"
                className={styles.group}
                aria-label={t(
                  bosnianForm(
                    marker.count,
                    msg("{count} djelatnost na ovom mjestu"),
                    msg("{count} djelatnosti na ovom mjestu"),
                    msg("{count} djelatnosti na ovom mjestu"),
                  ),
                  { count: marker.count },
                )}
              >
                {marker.count}
              </button>
            </OnMap>
          ),
        )}

      {map && maps && location.point && (
        <OnMap
          map={map}
          maps={maps}
          latitude={location.point.latitude}
          longitude={location.point.longitude}
          order={0}
        >
          <span className={styles.me} role="img" aria-label={t("Moja lokacija")}>
            <span />
          </span>
        </OnMap>
      )}

      {streets ? (
        <div className={styles.search}>
          <div className={styles.searchRow}>
            <button
              type="button"
              className={styles.glassRound}
              onClick={() => onCountry(shown)}
              aria-label={t("Nazad na {country}", { country: name })}
            >
              <Icon name="chevron" data-back="" />
            </button>
            {showField ? (
              <label className={styles.field}>
                <Icon name="search" />
                <span className={styles.srOnly}>{t("Pretraži na mapi")}</span>
                <input
                  type="search"
                  value={query}
                  maxLength={80}
                  enterKeyHint="search"
                  placeholder={place}
                  // Opened by a tap on the pill, the field takes the cursor at once.
                  // biome-ignore lint/a11y/noAutofocus: the person asked for the field by that tap.
                  autoFocus={searching}
                  onChange={(event) => setQuery(event.target.value)}
                  onBlur={() => {
                    if (!query) setSearching(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setQuery("");
                      setSearching(false);
                    }
                  }}
                />
              </label>
            ) : (
              // As drawn (prototype v5, Mapa): the place and how many businesses it has; a tap
              // turns it into the search of the map.
              <button
                type="button"
                className={styles.titlePill}
                onClick={() => setSearching(true)}
                aria-label={`${t("Pretraži na mapi")}: ${place}, ${businesses(nearby.length)}`}
              >
                <span className={styles.pillTitle} dir="auto">
                  {place}
                </span>
                <span className={styles.pillSub}>
                  {[category && t(category), businesses(nearby.length)].filter(Boolean).join(" · ")}
                </span>
              </button>
            )}
            <button
              type="button"
              className={`${styles.glassRound} ${styles.filterButton}`}
              aria-haspopup="dialog"
              aria-expanded={sheet.open}
              aria-label={`${t("Filteri")}${applied > 0 ? ` (${applied})` : ""}`}
              onClick={() => setSheet({ open: true, draft: filters })}
            >
              <Icon name="sliders" />
              {applied > 0 && <span aria-hidden="true">{applied}</span>}
            </button>
          </div>
          {categories.length > 1 && (
            <div className={styles.filters}>
              <button
                type="button"
                className="ui-pill"
                aria-pressed={!category}
                onClick={() => setCategory(null)}
              >
                {t("Sve")}
              </button>
              {categories.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="ui-pill"
                  aria-pressed={category === item}
                  onClick={() => setCategory(category === item ? null : item)}
                >
                  {t(item)}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className={styles.back}>
          <button
            type="button"
            className={styles.glassRound}
            onClick={onWorld}
            aria-label={t("Nazad na globus")}
          >
            <Icon name="chevron" data-back="" />
          </button>
          <button type="button" className={styles.glassPill} onClick={onWorld}>
            <Icon name="globe" />
            {t("Cijeli svijet")}
          </button>
        </div>
      )}

      {streets && !cardPin && (
        // The list at the foot (prototype v5, mapa-list): its head names the number; a tap pulls
        // it up over the map, and "Mapa" or the head lets it down again.
        <section
          className={styles.nearby}
          data-up={listUp || undefined}
          aria-label={t("Lista djelatnosti")}
        >
          <button
            ref={listHead}
            type="button"
            className={styles.nearbyHead}
            aria-expanded={listUp}
            onClick={() => setListUp(!listUp)}
          >
            <span className={styles.handle} aria-hidden="true" />
            <strong>
              {nearby.length ? businesses(nearby.length) : t("Nema djelatnosti za ovaj izbor.")}
            </strong>
          </button>
          <div className={styles.nearbyScroll} inert={!listUp || undefined}>
            <ul className={styles.list}>{nearby.slice(0, listedBusinesses).map(row)}</ul>
          </div>
          {listUp && (
            <button
              type="button"
              className={styles.mapButton}
              onClick={() => {
                setListUp(false);
                listHead.current?.focus({ preventScroll: true });
              }}
            >
              {t("Mapa")}
              <Icon name="pin" className={styles.mapIcon} />
            </button>
          )}
        </section>
      )}

      {streets ? (
        <div className={styles.foot} data-list={(!cardPin && !listUp) || undefined}>
          <button
            type="button"
            className={styles.glassRound}
            data-size="large"
            aria-label={t("Moja lokacija")}
            onClick={() => {
              wantMe.current = true;
              location.requestLocation();
              if (location.point && map)
                map.panTo({ lat: location.point.latitude, lng: location.point.longitude });
            }}
          >
            <Icon name="locate" />
          </button>
          {cardPin && (
            <section
              key={cardPin.id}
              className={styles.card}
              aria-label={cardPin.title}
              data-leaving={card.leaving || departing === cardPin.id || undefined}
              inert={card.leaving || departing === cardPin.id || undefined}
            >
              {/* As drawn (prototype v5, Mapa): the photograph across the card with the heart
                  on it, the name and the rating under it, then what it is and how far. */}
              <span className={styles.cardPhoto}>
                {cardPhoto ? (
                  <Image
                    src={sizedBusinessImage(cardPhoto.src, 960)}
                    alt=""
                    width={640}
                    height={340}
                    unoptimized
                  />
                ) : (
                  <AhiMark size={28} />
                )}
                <span className={styles.cardHeart}>
                  <FavoriteButton
                    businessId={cardPin.id}
                    title={cardPin.title}
                    compact
                    look="round"
                  />
                </span>
              </span>
              <div className={styles.cardTop}>
                <div>
                  <h2>
                    <Link
                      href={`/djelatnosti/${cardPin.id}`}
                      className={styles.cardTitle}
                      dir="auto"
                    >
                      {cardPin.title}
                    </Link>
                    {cardPin.verified && <VerificationBadge kind="business" />}
                    {cardPin.rating !== null && (
                      <span className={styles.cardRating}>
                        <Icon name="star" aria-hidden="true" />
                        {rating(cardPin.rating)}
                      </span>
                    )}
                  </h2>
                  <p>
                    {[
                      cardPin.kind && t(cardPin.kind),
                      location.point &&
                        distanceLabel(distanceMetres(location.point, cardPin), locale),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  <BusinessOpenStatus details={cardPin.details} inline />
                </div>
              </div>
              <div className={styles.cardActions}>
                {knowsHours(cardPin) ? (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => setHours({ id: cardPin.id, open: true })}
                  >
                    <Icon name="clock" />
                    {t("Radno vrijeme")}
                  </button>
                ) : (
                  <Link href={`/djelatnosti/${cardPin.id}`}>{t("Otvori profil")}</Link>
                )}
                <Link
                  href={`/djelatnosti/${cardPin.id}/uputstva`}
                  data-kind="main"
                  data-vt-own=""
                  onClick={(event) => {
                    if (!isPlainClick(event) || prefersReducedMotion()) return;
                    // The card slides down past the foot of the map, then the way opens.
                    event.preventDefault();
                    const href = event.currentTarget.getAttribute("href") ?? "";
                    router.prefetch(href);
                    setDeparting(cardPin.id);
                    window.setTimeout(() => router.push(href), sheetOutMs);
                  }}
                >
                  <Icon name="route" />
                  {t("Uputstva")}
                </Link>
              </div>
            </section>
          )}
          <Sheet
            open={Boolean(hoursPin && hours?.open)}
            onClose={() => setHours((last) => last && { ...last, open: false })}
            title={t("Radno vrijeme")}
            closeLabel={t("Zatvori")}
          >
            {hoursPin && <BusinessHours details={hoursPin.details} />}
          </Sheet>
          {/* The filters of the place, in a sheet from the foot: nothing changes on the map
              until "Prikaži". */}
          <Sheet
            open={sheet.open}
            onClose={() => setSheet((last) => ({ ...last, open: false }))}
            title={t("Filteri")}
            closeLabel={t("Zatvori")}
          >
            <div className={filterSheet.form} data-design="map-filters">
              {placeCategories.length > 1 && (
                <FilterChoices
                  title={t("Kategorija")}
                  value={sheet.draft.category ?? ""}
                  onChange={(value) =>
                    setSheet((last) => ({
                      ...last,
                      draft: { ...last.draft, category: value || null },
                    }))
                  }
                  choices={[
                    { value: "", label: t("Sve kategorije"), icon: "grid" },
                    ...placeCategories.map((item) => ({
                      value: item,
                      label: t(item),
                      icon: categoryIcon(item),
                      tone: categoryToneClass(item),
                    })),
                  ]}
                />
              )}
              <FilterSection title={t("Prikaži samo")}>
                <div>
                  <FilterSwitch
                    icon="clock"
                    label={t("Otvoreno sada")}
                    checked={sheet.draft.openNow}
                    onChange={(next) =>
                      setSheet((last) => ({ ...last, draft: { ...last.draft, openNow: next } }))
                    }
                  />
                  <FilterSwitch
                    icon="user"
                    label={t("Za žene")}
                    checked={sheet.draft.womenOnly}
                    onChange={(next) =>
                      setSheet((last) => ({ ...last, draft: { ...last.draft, womenOnly: next } }))
                    }
                  />
                </div>
              </FilterSection>
              <FilterFoot
                clearDisabled={mapFilterCount(sheet.draft) === 0}
                onClear={() => setSheet((last) => ({ ...last, draft: noMapFilters }))}
                onShow={() => {
                  setFilters(sheet.draft);
                  setSheet((last) => ({ ...last, open: false }));
                }}
              />
            </div>
          </Sheet>
        </div>
      ) : (
        <section className={styles.sheet} aria-label={name}>
          <span className={styles.handle} aria-hidden="true" />
          <h1 className={styles.country}>{name}</h1>
          <p className={styles.countryFacts}>
            {[
              t(
                bosnianForm(
                  shown.count,
                  msg("{count} djelatnost"),
                  msg("{count} djelatnosti"),
                  msg("{count} djelatnosti"),
                ),
                { count: shown.count },
              ),
              cities.length > 0 &&
                t(
                  bosnianForm(
                    cities.length,
                    msg("{count} grad"),
                    msg("{count} grada"),
                    msg("{count} gradova"),
                  ),
                  { count: cities.length },
                ),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {cities.length > 1 && (
            <div className={styles.cityChips}>
              <button type="button" aria-pressed={!chip} onClick={() => setChip(null)}>
                {t("Svi gradovi")}
              </button>
              {cities.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  aria-pressed={chip === item.name}
                  onClick={() => setChip(chip === item.name ? null : item.name)}
                >
                  {item.name} · {item.count}
                </button>
              ))}
            </div>
          )}
          <ul className={styles.list}>{listed.map(row)}</ul>
          <button type="button" className={styles.openCity} onClick={() => onCity(shown, opens)}>
            <Icon name="pin" />
            {opens ? t("Otvori mapu grada {city}", { city: opens }) : t("Otvori mapu")}
          </button>
        </section>
      )}
    </div>
  );
}
