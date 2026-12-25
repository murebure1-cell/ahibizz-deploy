import { cityKey, mapCountries, mapPins, mapPlaces, mapTotals } from "../lib/business-map";
import type { LiveTotals } from "../lib/live-totals";
import { getDatabase } from "./db";
import { publicBusinessWhere } from "./directory/public-rule";
import { createPublicDirectoryService } from "./directory/read-service";

type Database = Pick<ReturnType<typeof getDatabase>, "configured" | "query">;

/** Lights the globe draws; more would only cover each other. */
const mostPlaces = 60;

/**
 * "AhiBizz uživo": how many members, published businesses, cities and countries there are now,
 * and where the lights of the globe stand. Members are the personal accounts with a confirmed
 * e-mail; only their number leaves the server. Cities and countries are counted as on the map.
 */
export async function countLiveTotals(database: Database): Promise<LiveTotals> {
  const [rows, counted] = await Promise.all([
    createPublicDirectoryService({
      database: database as ReturnType<typeof getDatabase>,
    }).mapPins(),
    database.query(
      `SELECT (SELECT count(*)::int FROM auth_user WHERE account_kind='personal'
                 AND "emailVerified" AND erased_at IS NULL) AS members,
              (SELECT count(*)::int FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id
                WHERE ${publicBusinessWhere}) AS businesses`,
    ),
  ]);
  const pins = mapPins(rows);
  const countries = mapCountries(pins);
  const { members, businesses } = counted.rows[0] as { members: number; businesses: number };
  const newest = pins.find((pin) => pin.city);
  const newestCity =
    newest?.city &&
    countries
      .flatMap((country) => country.cities)
      .find((city) => cityKey(city.name) === cityKey(newest.city ?? ""));
  return {
    members,
    businesses,
    cities: mapTotals(pins, countries).cities,
    countries: mapTotals(pins, countries).countries,
    places: mapPlaces(pins)
      .slice(0, mostPlaces)
      .map(({ latitude, longitude, country }) => ({
        // A place, not an address: a tenth of a degree is about ten kilometres.
        latitude: Math.round(latitude * 10) / 10,
        longitude: Math.round(longitude * 10) / 10,
        country,
      })),
    newest: newestCity
      ? {
          city: newestCity.name,
          latitude: Math.round(newestCity.latitude * 10) / 10,
          longitude: Math.round(newestCity.longitude * 10) / 10,
        }
      : null,
  };
}

let kept: { at: number; totals: Promise<LiveTotals> } | null = null;
/** The totals, counted at most once in 20 seconds however many people watch; null when they cannot be read. */
export async function readLiveTotals(): Promise<LiveTotals | null> {
  const database = getDatabase();
  if (!database.configured()) return null;
  if (!kept || Date.now() - kept.at > 20_000) {
    const next = { at: Date.now(), totals: countLiveTotals(database) };
    kept = next;
    next.totals.catch(() => {
      if (kept === next) kept = null;
    });
  }
  return kept.totals.catch(() => null);
}
