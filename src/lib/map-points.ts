import type { BusinessLocationResult, LocationPoint } from "./business-location";

/**
 * "Tačke na mapi" (the owner's decision of 2026-12-05): a published business that states an
 * address and has no point on the map gets one from that address, and only when the address is
 * exact. Whoever did not state an exact address gets none. Everything here is a pure rule; the
 * lookup itself is the app's address search (lib/geocoding.ts), handed in by the screen.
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
  /** The best result is a place, a district, a region or a country, not an address. */
  | "city-only"
  | "street-mismatch"
  | "city-mismatch"
  | "country-mismatch"
  /** The address search did not answer. */
  | "unavailable";

export type MapPointVerdict =
  | { exact: true; point: LocationPoint; found: string }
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

/** What is asked of the address search, or null when it would not accept the text. */
export function mapPointQuery(
  business: Pick<MapPointBusiness, "addressLine" | "city">,
): string | null {
  const query = [business.addressLine.trim(), business.city?.trim()].filter(Boolean).join(", ");
  return query.length >= 3 && query.length <= 160 ? query : null;
}

/**
 * Whether the best result of the address search is this business's exact address. It is, only
 * when the stated address has a street and a house number, the best (first) result is a house
 * or a street and nothing coarser, its street is the stated one, its settlement, district or
 * municipality is the stated city, and its country is the stated one when one is stated.
 */
export function judgeMapPoint(
  business: Pick<MapPointBusiness, "addressLine" | "city" | "countryCode">,
  results: readonly BusinessLocationResult[],
): MapPointVerdict {
  const refusal = mapPointRefusal(business);
  if (refusal) return { exact: false, reason: refusal };
  const best = results[0];
  if (!best) return { exact: false, reason: "not-found" };
  const found = best.label;
  if (best.level === "other") return { exact: false, reason: "city-only", found };
  const stated = streetWords(business.addressLine, business.city);
  const named = best.street ? streetWords(best.street, null) : [];
  const [fewer, more] = named.length <= stated.length ? [named, stated] : [stated, named];
  if (fewer.length === 0 || !fewer.every((word) => more.includes(word)))
    return { exact: false, reason: "street-mismatch", found };
  const city = placeName(business.city ?? "");
  if (!best.places.some((place) => placeName(place) === city))
    return { exact: false, reason: "city-mismatch", found };
  if (business.countryCode && best.countryCode !== business.countryCode.toUpperCase())
    return { exact: false, reason: "country-mismatch", found };
  return {
    exact: true,
    point: { latitude: best.point.latitude, longitude: best.point.longitude },
    found,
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

/** The pause between two questions to the public address search. */
export const mapPointPauseMs = 1200;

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
  search: (query: string, signal: AbortSignal) => Promise<BusinessLocationResult[]>;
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
        verdict = judgeMapPoint(business, await search(query, signal));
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
