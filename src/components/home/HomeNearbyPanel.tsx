"use client";

import Link from "next/link";
import type { LocationPoint } from "../../lib/business-location";
import { distanceLabel } from "../../lib/business-map";
import { distanceMetres } from "../../lib/device-location";
import { localNumber } from "../../lib/number-format";
import type { PublicBusinessView } from "../../lib/public-business";
import { Icon } from "../Icon";
import { useI18n } from "../i18n/LocaleProvider";
import { useNearby } from "./HomeNearby";
import styles from "./home-web.module.css";

const mapWidth = 300;
const mapHeight = 150;

type Pin = { id: string; x: number; y: number };

/**
 * The panel's little map is drawn, not a map service: the businesses (and the visitor, when the
 * device gave a point) are placed by their coordinates inside a padded frame.
 */
export function nearbyPanelPins(
  businesses: readonly Pick<PublicBusinessView, "id" | "latitude" | "longitude">[],
  point: Pick<LocationPoint, "latitude" | "longitude"> | null,
): { pins: Pin[]; you: Pin | null } {
  const placed = businesses.filter(
    (business): business is typeof business & { latitude: number; longitude: number } =>
      Number.isFinite(business.latitude) && Number.isFinite(business.longitude),
  );
  const all = [...placed, ...(point ? [{ id: "you", ...point }] : [])];
  if (!all.length) return { pins: [], you: null };
  const latitudes = all.map((item) => item.latitude);
  const longitudes = all.map((item) => item.longitude);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  const latitudeSpan = Math.max(north - south, 0.004);
  const longitudeSpan = Math.max(east - west, 0.006);
  const project = (latitude: number, longitude: number) => ({
    x: Math.round(28 + ((longitude - west) / longitudeSpan) * (mapWidth - 56)),
    y: Math.round(22 + ((north - latitude) / latitudeSpan) * (mapHeight - 44)),
  });
  return {
    pins: placed.map((business) => ({
      id: business.id,
      ...project(business.latitude, business.longitude),
    })),
    you: point ? { id: "you", ...project(point.latitude, point.longitude) } : null,
  };
}

/** "U blizini" on the wide home: the drawn map and the four nearest with their distance. */
export function HomeNearbyPanel({ businesses }: { businesses: readonly PublicBusinessView[] }) {
  const { t, locale } = useI18n();
  const { location, useGps } = useNearby();
  const point = useGps ? location.point : null;
  const away = (business: PublicBusinessView) =>
    point && business.latitude !== null && business.longitude !== null
      ? distanceMetres(point, { latitude: business.latitude, longitude: business.longitude })
      : Number.POSITIVE_INFINITY;
  // With the device's point the four nearest; in a chosen place the list keeps its own order.
  const shown = (point ? [...businesses].sort((a, b) => away(a) - away(b)) : businesses).slice(
    0,
    4,
  );
  if (!shown.length) return null;
  const { pins, you } = nearbyPanelPins(shown, point);
  return (
    <div className={styles.panel}>
      <svg
        className={styles.panelMap}
        viewBox={`0 0 ${mapWidth} ${mapHeight}`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        focusable="false"
      >
        <rect className={styles.mapLand} width={mapWidth} height={mapHeight} />
        <path className={styles.mapWater} d="M0 104C60 88 90 120 150 102S250 76 300 90V150H0Z" />
        <path
          className={styles.mapRoad}
          d="M-10 50 320 28M40 -10 70 160M150 -10 140 160M-10 126 320 112M230 -10 250 160"
        />
        {you && (
          <>
            <circle className={styles.mapHalo} cx={you.x} cy={you.y} r="20" />
            <circle className={styles.mapYou} cx={you.x} cy={you.y} r="7" />
          </>
        )}
        {pins.map((pin) => (
          <circle key={pin.id} className={styles.mapPin} cx={pin.x} cy={pin.y} r="7" />
        ))}
      </svg>
      <ul className={styles.panelList}>
        {shown.map((business) => {
          const kind = business.subcategoryName || business.categoryName;
          const city = business.city?.trim() || null;
          const metres = away(business);
          const distance = Number.isFinite(metres) ? distanceLabel(metres, locale) : "";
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
              <Link href={`/djelatnosti/${business.id}`} className={styles.panelRow}>
                <span className={styles.panelText}>
                  <strong dir="auto">{business.title}</strong>
                  <span className={`${styles.meta} ${styles.panelMeta}`}>
                    {kind && <span>{t(kind)}</span>}
                    {city && <span dir="auto">{city}</span>}
                  </span>
                </span>
                <span className={styles.panelFacts}>
                  {distance && <strong>{distance}</strong>}
                  {rating && (
                    <span>
                      <Icon name="star" />
                      <span className={styles.srOnly}>{t("{value} od 5", { value: rating })}</span>
                      <span aria-hidden="true">{rating}</span>
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
