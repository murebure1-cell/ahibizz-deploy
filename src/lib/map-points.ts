import type { LocationPoint } from "./business-location";
import { countryLabel } from "./people";
import type { GeocodedAddress } from "./place-search";

/**
 * "Tačke na mapi" (the owner's decision of 2026-12-05): a published business that states an
 * address and has no point on the map gets one from that address, and only when the address is
 * exact. Whoever did not state an exact address gets none. Everything here is a pure rule; the
 * lookup itself is Google's Geocoder (lib/google-places.ts), handed in by the screen.
 */
export type MapPointBusiness = {
  id: string;
  title: string;
  addressLine: string;
  city: string | null;
  countryCode: string | null;
  version: number;
};

/** What the server answers for one business of a write. */
export type MapPointWrite =
  | { businessId: string; result: "set"; version: number }
  | { businessId: string; result: "skipped"; reason: string };

export type MapPointReason =
  /** The stated address has no house number. */
  | "no-number"
  /** The stated address names no street: only a place, a region or a postal code. */
  | "no-street"
  /** The business states no city, so a found address cannot be compared with one. */
  | "no-city"
  | "not-found"
  /** The best result is the street without the house. */
  | "street-only"
  /** The best result is a place, a district, a region, a country or anything but an address. */
  | "city-only"
  /** An address, but placed only roughly (the middle of an area), not at the house. */
  | "imprecise"
  /** Google matched only a part of what was asked. */
  | "partial"
  | "city-mismatch"
  | "country-mismatch"
  /** The address search did not answer. */
  | "unavailable";

export type MapPointVerdict =
  | {
      exact: true;
      point: LocationPoint;
      found: string;
      /** Found at the house itself, or estimated along the street between known numbers. */
      precision: "rooftop" | "interpolated";
    }
  | { exact: false; reason: MapPointReason; found?: string };

/** Lower case, without diacritics (č, ć, š, ž; đ as dj), punctuation and doubled blanks. */
export function plainPlace(value: string): string {
  return value
    .toLowerCase()
    .replace(/đ/g, "dj")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Words that say "street" or "number" and name nothing. */
const fillers = new Set(["ulica", "ul", "br", "broj", "bb", "street", "str", "strasse"]);
/** "Grad Tuzla" and "Općina Ilidža" are Tuzla and Ilidža. */
const placeKinds = new Set(["grad", "opcina", "opstina"]);

function placeName(value: string): string {
  return plainPlace(value)
    .split(" ")
    .filter((word) => word && !placeKinds.has(word))
    .join(" ");
}

function streetWords(value: string, city: string | null): string[] {
  let plain = ` ${plainPlace(value)} `;
  const place = city ? placeName(city) : "";
  if (place) plain = plain.split(` ${place} `).join(" ");
  return plain
    .split(" ")
    .filter((word) => word.length > 1 && !/\d/.test(word) && !fillers.has(word));
}

/**
 * A house number: one to four digits with an optional letter ("12", "12a", "12 a"), standing on
 * their own. "1." in "Ulica 1. maja" is part of a name and a five-digit postal code is no house
 * number.
 */
const houseNumber = /(?<![\p{L}\d])\d{1,4}(?:\s?\p{L})?(?![\p{L}\d.])/u;

/**
 * Why this business is not even looked up, or null when its address can be exact: it must hold
 * a street name and a house number, and the business must state a city to compare with.
 */
export function mapPointRefusal(
  business: Pick<MapPointBusiness, "addressLine" | "city">,
): MapPointReason | null {
  if (!houseNumber.test(business.addressLine)) return "no-number";
  if (streetWords(business.addressLine, business.city).length === 0) return "no-street";
  if (!business.city || !placeName(business.city)) return "no-city";
  return null;
}

/**
 * What is asked of the Geocoder: the address line, the city and the country, with the country
 * also as the region the answer leans to. Null when there is nothing sensible to ask.
 */
export function mapPointQuery(
  business: Pick<MapPointBusiness, "addressLine" | "city" | "countryCode">,
): { address: string; region?: string } | null {
  const code = business.countryCode?.trim() ?? "";
  const known = /^[a-z]{2}$/i.test(code);
  const address = [
    business.addressLine.trim(),
    business.city?.trim(),
    known ? countryLabel(code.toUpperCase()) : "",
  ]
    .filter(Boolean)
    .join(", ");
  if (address.length < 3 || address.length > 300) return null;
  return { address, ...(known ? { region: code.toLowerCase() } : {}) };
}

const addressTypes = ["street_address", "premise", "subpremise"];

/**
 * Whether the Geocoder's best (first) result is this business's exact address. It is, only when
 * the stated address has a street and a house number, the result is an address or a building
 * (not a street, a place or anything coarser), Google placed it at the house or along the
 * street between known numbers, matched all of what was asked, and its settlement or
 * administrative area is the stated city and its country the stated one when one is stated.
 */
export function judgeMapPoint(
  business: Pick<MapPointBusiness, "addressLine" | "city" | "countryCode">,
  results: readonly GeocodedAddress[],
): MapPointVerdict {
  const refusal = mapPointRefusal(business);
  if (refusal) return { exact: false, reason: refusal };
  const best = results[0];
  if (!best) return { exact: false, reason: "not-found" };
  const found = best.formatted;
  const no = (reason: MapPointReason): MapPointVerdict => ({ exact: false, reason, found });
  if (!best.types.some((type) => addressTypes.includes(type)))
    return no(best.types.includes("route") ? "street-only" : "city-only");
  if (best.locationType !== "ROOFTOP" && best.locationType !== "RANGE_INTERPOLATED")
    return no("imprecise");
  if (best.partialMatch) return no("partial");
  const city = placeName(business.city ?? "");
  if (!best.places.some((place) => placeName(place) === city)) return no("city-mismatch");
  if (business.countryCode && best.countryCode !== business.countryCode.toUpperCase())
    return no("country-mismatch");
  return {
    exact: true,
    point: { latitude: best.point.latitude, longitude: best.point.longitude },
    found,
    precision: best.locationType === "ROOFTOP" ? "rooftop" : "interpolated",
  };
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

/** The pause between two questions to the Geocoder. */
export const mapPointPauseMs = 300;

/**
 * Looks the businesses up one after another, never two at once, with a pause between two
 * questions. A business whose address cannot be exact is not asked about at all. A question
 * that fails is "unavailable"; after three failures in a row the service is taken as down and
 * the rest is not asked. Stopping (the signal) rejects.
 */
export async function lookUpMapPoints({
  businesses,
  search,
  signal,
  wait = pause,
  pauseMs = mapPointPauseMs,
  onVerdict,
}: {
  businesses: readonly MapPointBusiness[];
  search: (
    query: { address: string; region?: string },
    signal: AbortSignal,
  ) => Promise<GeocodedAddress[]>;
  signal: AbortSignal;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  pauseMs?: number;
  onVerdict?: (id: string, verdict: MapPointVerdict, done: number) => void;
}): Promise<Map<string, MapPointVerdict>> {
  const verdicts = new Map<string, MapPointVerdict>();
  let asked = false;
  let failures = 0;
  for (const business of businesses) {
    signal.throwIfAborted();
    const refusal = mapPointRefusal(business);
    const query = mapPointQuery(business);
    let verdict: MapPointVerdict;
    if (refusal) verdict = { exact: false, reason: refusal };
    else if (!query) verdict = { exact: false, reason: "not-found" };
    else if (failures >= 3) verdict = { exact: false, reason: "unavailable" };
    else {
      if (asked) await wait(pauseMs, signal);
      asked = true;
      try {
        const results = await search(query, signal);
        signal.throwIfAborted();
        verdict = judgeMapPoint(business, results);
        failures = 0;
      } catch (error) {
        if (signal.aborted) throw error;
        failures++;
        verdict = { exact: false, reason: "unavailable" };
      }
    }
    verdicts.set(business.id, verdict);
    onVerdict?.(business.id, verdict, verdicts.size);
  }
  return verdicts;
}
