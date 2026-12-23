"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { distanceLabel } from "../../../lib/business-map";
import { distanceMetres } from "../../../lib/device-location";
import { homePlacePath } from "../../../lib/front-page";
import { openPillState } from "../../../lib/home-cards";
import { fetchNearbyPages, nearbyDirectoryPath } from "../../../lib/home-nearby";
import { nearbyRows, nearbySketch, sketchBox, sketchReach } from "../../../lib/home-web";
import { localNumber } from "../../../lib/number-format";
import type { PublicBusinessView } from "../../../lib/public-business";
import { Icon } from "../../Icon";
import { useI18n } from "../../i18n/LocaleProvider";
import { useDeviceLocation } from "../../location/DeviceLocation";
import { OnMap } from "../../map/OnMap";
import { useStyledMap } from "../../map/useStyledMap";
import styles from "./web-home.module.css";

const quickCities = ["Sarajevo", "Tuzla", "Zenica", "Mostar", "Banja Luka", "Bihać"];

type Category = { id: string; name: string; parentId: string | null };
type Nearby =
  | { state: "idle" }
  | { state: "loading"; key: string }
  | { state: "ready"; key: string; items: PublicBusinessView[] }
  | { state: "failed"; key: string };

/**
 * "U blizini" (board RacPocetna): the nearest businesses in order of distance from the device
 * when it has shared its place, otherwise the businesses of the person's city (the place chosen
 * in the address, else the city of the profile). Above them a Google map with a numbered pin
 * for each; while the map is on its way, or when Google cannot show it, a drawn stand-in with
 * the same numbers in their true directions and a sentence saying so, never an empty strip.
 */
export function HomeWebNearby({
  place,
  placeBusinesses,
  categories,
  explicit,
}: {
  place: string;
  /** The place's businesses as the server read them; null when there is no place or no read. */
  placeBusinesses: PublicBusinessView[] | null;
  categories: Category[];
  /** The place was chosen in this address: it wins over the device's position until asked. */
  explicit: boolean;
}) {
  const { t, locale } = useI18n();
  const [wantGps, setWantGps] = useState(!explicit);
  const location = useDeviceLocation({ active: wantGps });
  const point = wantGps ? location.point : null;
  const path = point ? nearbyDirectoryPath(point) : null;
  const [nearby, setNearby] = useState<Nearby>({ state: "idle" });
  const [now, setNow] = useState<Date | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => setNow(new Date()), []);
  useEffect(() => {
    if (!path) return;
    const key = `${path}#${attempt}`;
    const abort = new AbortController();
    const timeout = window.setTimeout(() => abort.abort(), 12_000);
    setNearby((current) =>
      current.state === "ready" && current.key.startsWith(path)
        ? current
        : { state: "loading", key },
    );
    fetchNearbyPages(path, categories, 1, 1, abort.signal)
      .then((result) => setNearby({ state: "ready", key, items: result.items }))
      .catch(() => {
        if (!abort.signal.aborted) setNearby({ state: "failed", key });
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      abort.abort();
    };
  }, [path, categories, attempt]);

  const gps = Boolean(point);
  const distance = (business: PublicBusinessView) =>
    point && business.latitude !== null && business.longitude !== null
      ? distanceMetres(point, { latitude: business.latitude, longitude: business.longitude })
      : null;
  // Near the device the list is ordered by distance alone; a city keeps the directory's order.
  const source = gps ? (nearby.state === "ready" ? nearby.items : []) : (placeBusinesses ?? []);
  const rows = (
    gps
      ? [...source].sort(
          (a, b) =>
            (distance(a) ?? Number.POSITIVE_INFINITY) - (distance(b) ?? Number.POSITIVE_INFINITY),
        )
      : source
  ).slice(0, nearbyRows);
  const waiting = gps && nearby.state !== "ready" && nearby.state !== "failed";
  const sub = gps ? t("tvoja lokacija") : place;

  return (
    <section className={styles.section} aria-labelledby="home-web-nearby">
      <div className={styles.head}>
        <h2 id="home-web-nearby">{t("U blizini")}</h2>
        {sub && (
          <span className={styles.headSub} dir="auto">
            {sub}
          </span>
        )}
        <Link className={styles.headLink} href="/mapa" prefetch={false}>
          {t("Mapa")}
          <Icon name="arrow" />
        </Link>
      </div>
      <div className={`${styles.card} ${styles.near}`} data-design="home-web-nearby">
        <NearbyMap rows={rows} point={point} gps={gps} waiting={waiting} />
        <div className={styles.nearList}>
          {rows.length > 0 ? (
            <>
              <ol className={styles.nearRows}>
                {rows.map((business, index) => {
                  const kind = business.subcategoryName || business.categoryName;
                  const open = now ? openPillState(business.details, now) : null;
                  const metres = distance(business);
                  const reviews = business.reviews;
                  const rating =
                    reviews && reviews.count > 0 && reviews.sum >= reviews.count
                      ? localNumber(locale, reviews.sum / reviews.count, {
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        })
                      : null;
                  return (
                    <li key={business.id}>
                      <Link
                        href={`/djelatnosti/${business.id}`}
                        data-sponsored={business.sponsored || undefined}
                        className={styles.nearRow}
                        prefetch={false}
                      >
                        <span className={styles.number} aria-hidden="true">
                          {index + 1}
                        </span>
                        <span className={styles.nearText}>
                          <strong dir="auto">{business.title}</strong>
                          <span className={styles.meta}>
                            {business.sponsored && <span>{t("Sponzorisano")}</span>}
                            {kind && <span>{t(kind)}</span>}
                            {open && (
                              <span>
                                {"time" in open ? t(open.text, { time: open.time }) : t(open.text)}
                              </span>
                            )}
                            {!open && business.city && <span dir="auto">{business.city}</span>}
                          </span>
                        </span>
                        <span className={styles.nearFacts}>
                          {metres !== null && <bdi>{distanceLabel(metres, locale)}</bdi>}
                          {rating && (
                            <span className={styles.nearRating}>
                              <Icon name="star" />
                              <span className={styles.srOnly}>
                                {t("{value} od 5", { value: rating })}
                              </span>
                              <span aria-hidden="true">{rating}</span>
                            </span>
                          )}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
              <div className={styles.nearFoot}>
                <Link className={styles.link} href="/mapa" prefetch={false}>
                  {t("Otvori mapu")}
                  <Icon name="arrow" />
                </Link>
                {!gps && location.permission !== "denied" && (
                  <button
                    type="button"
                    className={styles.quiet}
                    disabled={location.status === "locating"}
                    onClick={() => {
                      setWantGps(true);
                      location.requestLocation();
                    }}
                  >
                    <Icon name="pin" />
                    {location.status === "locating"
                      ? t("Pronalazimo lokaciju…")
                      : t("Koristi moju lokaciju")}
                  </button>
                )}
              </div>
            </>
          ) : (
            <NearbyEmpty
              gps={gps}
              place={place}
              state={nearby.state}
              denied={location.permission === "denied"}
              locating={location.status === "locating"}
              unavailable={!gps && placeBusinesses === null && Boolean(place)}
              onLocate={() => {
                setWantGps(true);
                location.requestLocation();
              }}
              onRetry={() => setAttempt((value) => value + 1)}
            />
          )}
        </div>
      </div>
    </section>
  );
}

/** What the card says when it has no business to list yet, with one step forward. */
function NearbyEmpty({
  gps,
  place,
  state,
  denied,
  locating,
  unavailable,
  onLocate,
  onRetry,
}: {
  gps: boolean;
  place: string;
  state: Nearby["state"];
  denied: boolean;
  locating: boolean;
  unavailable: boolean;
  onLocate: () => void;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  if (gps && (state === "loading" || state === "idle"))
    return (
      <div className={styles.nearEmpty}>
        <p role="status">{t("Tražimo djelatnosti u blizini…")}</p>
      </div>
    );
  if ((gps && state === "failed") || unavailable)
    return (
      <div className={styles.nearEmpty}>
        <p>
          {t("Imenik trenutno nije dostupan. Osvježi stranicu ili pokušaj za nekoliko minuta.")}
        </p>
        {gps && (
          <button type="button" className={`${styles.ghost} ${styles.locate}`} onClick={onRetry}>
            {t("Pokušaj ponovo")}
          </button>
        )}
      </div>
    );
  return (
    <div className={styles.nearEmpty}>
      <p>
        {gps
          ? t("U tvojoj blizini još nema objavljenih djelatnosti.")
          : place
            ? t("Još nema objavljenih djelatnosti za {place}.", { place })
            : denied
              ? t("Lokacija je isključena. Izaberi grad ili je uključi u postavkama preglednika.")
              : t("Uključi lokaciju ili izaberi grad, pa ti pokažemo šta je blizu.")}
      </p>
      {!gps && !denied && (
        <button
          type="button"
          className={`${styles.ghost} ${styles.locate}`}
          onClick={onLocate}
          disabled={locating}
        >
          <Icon name="pin" />
          {locating ? t("Pronalazimo lokaciju…") : t("Koristi moju lokaciju")}
        </button>
      )}
      {!gps && !place && (
        <nav className={styles.cities} aria-label={t("Brzi izbor grada")}>
          {quickCities.map((city) => (
            <Link key={city} href={homePlacePath(city)} scroll={false} prefetch={false}>
              {city}
            </Link>
          ))}
        </nav>
      )}
      {(gps || place) && (
        <Link className={styles.link} href="/pretraga" prefetch={false}>
          {t("Pretraži djelatnosti")}
          <Icon name="arrow" />
        </Link>
      )}
    </div>
  );
}

/**
 * The map over the list. The drawn stand-in is always there; Google's streets are asked for only
 * when there is something to place, and they cover the stand-in once drawn.
 */
function NearbyMap({
  rows,
  point,
  gps,
  waiting,
}: {
  rows: readonly PublicBusinessView[];
  point: { latitude: number; longitude: number } | null;
  gps: boolean;
  waiting: boolean;
}) {
  const { t } = useI18n();
  const [drawn, setDrawn] = useState<"loading" | "ready" | "unavailable">("loading");
  const sketch = useMemo(() => nearbySketch(rows, point), [rows, point]);
  const spots = useMemo(
    () => [
      ...rows.flatMap((row, index) =>
        row.latitude !== null && row.longitude !== null
          ? [{ id: row.id, number: index + 1, lat: row.latitude, lng: row.longitude }]
          : [],
      ),
    ],
    [rows],
  );
  const placeable = spots.length > 0 || point !== null;
  const note = waiting
    ? t("Tražimo djelatnosti u blizini…")
    : !placeable
      ? t("Izaberi grad ili uključi lokaciju i mapa ih pokaže.")
      : drawn === "unavailable"
        ? gps
          ? t("Mapa trenutno nije dostupna. Djelatnosti su poredane po udaljenosti od tebe.")
          : t("Mapa trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.")
        : gps
          ? t("Mapa se učitava. Djelatnosti su poredane po udaljenosti od tebe.")
          : t("Mapa se učitava.");
  return (
    <div className={styles.nearMap} data-map={placeable ? drawn : "none"}>
      {placeable && <GoogleNearby spots={spots} point={point} onState={setDrawn} />}
      <div className={styles.placeholder}>
        <svg
          viewBox={`0 0 ${sketchBox.width} ${sketchBox.height}`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
          focusable="false"
        >
          <circle
            className={styles.ring}
            cx={sketchBox.width / 2}
            cy={sketchBox.height / 2}
            r={sketchReach + 8}
          />
          <circle
            className={styles.ring}
            cx={sketchBox.width / 2}
            cy={sketchBox.height / 2}
            r={(sketchReach + 8) / 2}
          />
          {sketch.you && (
            <>
              <circle className={styles.youHalo} cx={sketch.you.x} cy={sketch.you.y} r="26" />
              <circle className={styles.youDot} cx={sketch.you.x} cy={sketch.you.y} r="7" />
            </>
          )}
          {sketch.pins.map((pin) => (
            <g key={pin.id} transform={`translate(${pin.x} ${pin.y})`}>
              <circle className={styles.sketchPin} r="17" />
              <text className={styles.sketchNumber} y="5" textAnchor="middle">
                {pin.number}
              </text>
            </g>
          ))}
        </svg>
        <p className={styles.placeholderNote}>
          <Icon name="layers" />
          <span role="status">{note}</span>
        </p>
      </div>
    </div>
  );
}

/** Google's streets in the app's colours, framed on the rows and the person, with their numbers. */
function GoogleNearby({
  spots,
  point,
  onState,
}: {
  spots: readonly { id: string; number: number; lat: number; lng: number }[];
  point: { latitude: number; longitude: number } | null;
  onState: (state: "loading" | "ready" | "unavailable") => void;
}) {
  const target = useRef<HTMLDivElement>(null);
  const first = point ? { lat: point.latitude, lng: point.longitude } : spots[0];
  const styled = useStyledMap(target, {
    centre: first ? { lat: first.lat, lng: first.lng } : { lat: 43.8563, lng: 18.4131 },
    zoom: 13,
    kind: "streets",
    gesture: "cooperative",
  });
  const google = styled.state === "ready" ? styled.map : null;
  const api = styled.state === "ready" ? styled.maps : null;
  const frame = [
    ...spots.map((spot) => `${spot.lat},${spot.lng}`),
    ...(point ? [`${point.latitude},${point.longitude}`] : []),
  ].join(";");

  useEffect(() => onState(styled.state), [styled.state, onState]);
  useEffect(() => {
    if (!google || !frame) return;
    const places = frame.split(";").map((pair) => pair.split(",").map(Number));
    const lats = places.map(([lat]) => lat ?? 0);
    const lngs = places.map(([, lng]) => lng ?? 0);
    const bounds = {
      south: Math.min(...lats),
      north: Math.max(...lats),
      west: Math.min(...lngs),
      east: Math.max(...lngs),
    };
    if (bounds.north - bounds.south < 0.002 && bounds.east - bounds.west < 0.002) {
      google.setCenter({
        lat: (bounds.north + bounds.south) / 2,
        lng: (bounds.east + bounds.west) / 2,
      });
      google.setZoom(15);
    } else google.fitBounds(bounds, 56);
  }, [google, frame]);

  return (
    <>
      <div ref={target} className={styles.mapCanvas} />
      {google &&
        api &&
        spots.map((spot) => (
          <OnMap
            key={spot.id}
            map={google}
            maps={api}
            latitude={spot.lat}
            longitude={spot.lng}
            order={10 - spot.number}
          >
            <span className={styles.pin} aria-hidden="true">
              {spot.number}
            </span>
          </OnMap>
        ))}
      {google && api && point && (
        <OnMap
          map={google}
          maps={api}
          latitude={point.latitude}
          longitude={point.longitude}
          layer="float"
        >
          <span className={styles.youPin} aria-hidden="true" />
        </OnMap>
      )}
    </>
  );
}
