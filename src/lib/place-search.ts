import type { BusinessLocationResult, LocationPoint } from "./business-location";

/**
 * The search for a place: a business by its name, an address, a city or a country (the owner,
 * 2026-12-05: whatever exists must be offered, the person picks exactly their address and the
 * marker stands on it at once). Google's Places (New) and Geocoder answer; the older address
 * search (lib/geocoding.ts, Photon) answers when Google cannot be loaded or refuses.
 *
 * Nothing here touches `google.maps`: Google is reached through `GooglePlaceApi`, which
 * lib/google-places.ts fills in the browser and a test fills with made-up answers.
 */
export type Bounds = { south: number; west: number; north: number; east: number };

/** One part of an address as Places (New) names it. */
export type PlaceComponent = { longText: string; shortText: string; types: readonly string[] };

/** The fields asked of a chosen place; nothing else is fetched (and billed). */
export const placeFields = [
  "location",
  "formattedAddress",
  "addressComponents",
  "displayName",
  "viewport",
] as const;

export type GooglePlaceFields = {
  location: { lat: number; lng: number } | null;
  formattedAddress: string | null;
  displayName: string | null;
  addressComponents: readonly PlaceComponent[];
  viewport: Bounds | null;
};
export type GooglePrediction = {
  placeId: string;
  /** The name of the place or the street. */
  main: string;
  /** Where it is: street, city, country. */
  secondary: string;
  /** Fetches the place's fields in the session of the suggestion, which ends that session. */
  fetchFields(fields: readonly string[]): Promise<GooglePlaceFields>;
};
export type GoogleSuggestRequest = {
  input: string;
  sessionToken: unknown;
  locationBias?: Bounds;
  region?: string;
};
export type GoogleGeocodeRequest =
  | { address: string; region?: string }
  | { location: { lat: number; lng: number } };
export type GooglePlaceApi = {
  newSession(): unknown;
  suggestions(request: GoogleSuggestRequest): Promise<GooglePrediction[]>;
  /** The Geocoder's results as Google gives them; no result is an empty list, not a failure. */
  geocode(request: GoogleGeocodeRequest): Promise<unknown[]>;
};

export type PlaceSuggestion = { id: string; main: string; secondary: string };
export type PlaceAddress = {
  addressLine: string | null;
  city: string | null;
  countryCode: string | null;
};
export type PlaceChoice = PlaceAddress & {
  point: LocationPoint;
  label: string;
  /** The area the place covers, so a city or a country is shown whole. */
  viewport: Bounds | null;
};

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
/** Provider text is bounded plain text; it is only ever rendered as text. */
function plain(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = Array.from(value.replace(/\s+/g, " ").trim()).slice(0, max).join("");
  return text || null;
}
function countryCode(value: unknown): string | null {
  return typeof value === "string" && /^[a-z]{2}$/i.test(value) ? value.toUpperCase() : null;
}
function point(latitude: unknown, longitude: unknown): LocationPoint | null {
  return typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
    ? { latitude, longitude }
    : null;
}

/** Whether the words stand in the text on their own, whatever the case. */
function holds(text: string, words: string): boolean {
  const at = text.toLowerCase().indexOf(words.toLowerCase());
  if (at < 0) return false;
  const edge = /[\p{L}\d]/u;
  return !edge.test(text[at - 1] ?? "") && !edge.test(text[at + words.length] ?? "");
}

/**
 * The address fields of the editor from a place or a Geocoder result.
 *
 * The address line is Google's own formatted address up to the part that names the city, the
 * postal code or the country: its parts do not always say what they are (a street may arrive
 * unnamed, with "br" as the route), so "route number" is used only when there is no formatted
 * address. A city or a country has nothing before that part and gets no address line.
 *
 * The city is the settlement's clean name: the Geocoder says "Tuzla Grad" where the address
 * itself says "Tuzla", and then the address is believed.
 */
export function placeAddress(
  components: readonly PlaceComponent[],
  formattedAddress: string | null = null,
): PlaceAddress {
  const part = (...types: string[]) => {
    for (const type of types) {
      const found = components.find((component) => component.types.includes(type));
      if (found) return found;
    }
    return null;
  };
  const formatted = plain(formattedAddress, 240);
  let city = plain(part("locality", "postal_town", "administrative_area_level_3")?.longText, 100);
  const bare = city?.replace(/\s+grad$/i, "") ?? "";
  if (
    city &&
    formatted &&
    bare &&
    bare !== city &&
    !holds(formatted, city) &&
    holds(formatted, bare)
  )
    city = bare;
  const route = plain(part("route")?.longText, 180);
  const number = plain(part("street_number")?.longText, 20);
  let addressLine = route ? [route, number].filter(Boolean).join(" ") : null;
  if (formatted) {
    const ends = [
      city,
      plain(part("postal_code")?.longText, 20),
      plain(part("country")?.longText, 100),
    ].filter((value): value is string => value !== null);
    const parts = formatted.split(",").map((value) => value.trim());
    const cut = parts.findIndex((value) => ends.some((end) => holds(value, end)));
    // Without a part to cut at, the formatted address cannot be read; the parts decide.
    if (cut >= 0) addressLine = plain(parts.slice(0, cut).filter(Boolean).join(", "), 200);
  }
  return { addressLine, city, countryCode: countryCode(part("country")?.shortText) };
}

/** A chosen place for the editor, or null when Google gave no usable position. */
export function placeChoice(
  fields: GooglePlaceFields,
  suggestion: PlaceSuggestion,
): PlaceChoice | null {
  const position = point(fields.location?.lat, fields.location?.lng);
  if (!position) return null;
  const name = plain(fields.displayName, 160) ?? suggestion.main;
  const address = plain(fields.formattedAddress, 240) ?? suggestion.secondary;
  const label = address.toLowerCase().startsWith(name.toLowerCase())
    ? address
    : [name, address].filter(Boolean).join(", ");
  const view = fields.viewport;
  const viewport =
    view && point(view.south, view.west) && point(view.north, view.east)
      ? { south: view.south, west: view.west, north: view.north, east: view.east }
      : null;
  return {
    ...placeAddress(fields.addressComponents, fields.formattedAddress),
    point: position,
    label: plain(label, 240) ?? name,
    viewport,
  };
}

/** One result of Google's Geocoder, read strictly: what cannot be read is not there. */
export type GeocodedAddress = {
  types: readonly string[];
  /** ROOFTOP, RANGE_INTERPOLATED, GEOMETRIC_CENTER or APPROXIMATE; "" when not given. */
  locationType: string;
  partialMatch: boolean;
  formatted: string;
  point: LocationPoint;
  /** The settlement and the administrative areas it lies in, for comparing a city. */
  places: readonly string[];
  countryCode: string | null;
  components: readonly PlaceComponent[];
};

function coordinate(value: unknown): number | null {
  const read = typeof value === "function" ? (value as () => unknown)() : value;
  return typeof read === "number" ? read : null;
}

/** Reads the Geocoder's results; `location` may be Google's LatLng or a plain pair. */
export function readGeocoderResults(input: unknown): GeocodedAddress[] {
  if (!Array.isArray(input)) return [];
  const results: GeocodedAddress[] = [];
  for (const value of input.slice(0, 10)) {
    if (!record(value) || !record(value.geometry) || !record(value.geometry.location)) continue;
    const location = value.geometry.location;
    const position = point(coordinate(location.lat), coordinate(location.lng));
    if (!position) continue;
    const strings = (list: unknown) =>
      Array.isArray(list) ? list.filter((item): item is string => typeof item === "string") : [];
    const components: PlaceComponent[] = [];
    for (const part of Array.isArray(value.address_components) ? value.address_components : []) {
      if (!record(part)) continue;
      const longText = plain(part.long_name, 180);
      if (longText)
        components.push({
          longText,
          shortText: plain(part.short_name, 180) ?? longText,
          types: strings(part.types),
        });
    }
    const places = components
      .filter((part) =>
        part.types.some(
          (type) =>
            type === "locality" ||
            type === "postal_town" ||
            type.startsWith("sublocality") ||
            type.startsWith("administrative_area_level_"),
        ),
      )
      .flatMap((part) => [part.longText, part.shortText]);
    results.push({
      types: strings(value.types),
      locationType:
        typeof value.geometry.location_type === "string" ? value.geometry.location_type : "",
      partialMatch: value.partial_match === true,
      formatted: plain(value.formatted_address, 240) ?? "",
      point: position,
      places: [...new Set(places)],
      countryCode: countryCode(
        components.find((part) => part.types.includes("country"))?.shortText,
      ),
      components,
    });
  }
  return results;
}

/** The option the arrow keys move to; -1 is the field itself. */
export function nextActiveOption(current: number, count: number, key: string): number {
  if (count <= 0) return -1;
  if (key === "ArrowDown") return current >= count - 1 ? 0 : current + 1;
  if (key === "ArrowUp") return current <= 0 ? count - 1 : current - 1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return current;
}

export const suggestDelayMs = 250;
export const suggestMinLength = 2;

export type PlaceSearch = ReturnType<typeof createPlaceSearch>;

/**
 * One search field's worth of state: the pause after typing, the session token and whether
 * Google still answers. A session runs from the first suggestion to the choice of a place (or
 * until the field is cleared), as Google bills it.
 */
export function createPlaceSearch({
  google,
  photon,
  wait = (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  delayMs = suggestDelayMs,
}: {
  /** Loads Google's library; a rejection means Google is off for this field. */
  google: () => Promise<GooglePlaceApi>;
  photon: {
    search(query: string, signal: AbortSignal): Promise<BusinessLocationResult[]>;
    reverse(point: LocationPoint, signal: AbortSignal): Promise<PlaceAddress | null>;
  };
  wait?: (ms: number) => Promise<void>;
  delayMs?: number;
}) {
  let revision = 0;
  let api: Promise<GooglePlaceApi> | null = null;
  let off = false;
  let session: unknown = null;
  let held = new Map<
    string,
    | { suggestion: PlaceSuggestion; prediction: GooglePrediction }
    | { suggestion: PlaceSuggestion; choice: PlaceChoice }
  >();

  async function loaded(): Promise<GooglePlaceApi> {
    api ??= google();
    return api;
  }

  return {
    /** "photon" once Google could not be loaded or refused; it is not asked again. */
    get source(): "google" | "photon" {
      return off ? "photon" : "google";
    },
    /**
     * Suggestions for what is typed, after the pause; null when a later keystroke, a choice or
     * `cancel` overtook this one. Fewer than two characters ask nobody. Rejects only when the
     * fallback search fails too.
     */
    async suggest(
      text: string,
      context: { bias?: Bounds | null; country?: string | null } = {},
      immediate = false,
    ): Promise<PlaceSuggestion[] | null> {
      const current = ++revision;
      const input = text.trim().slice(0, 160);
      if (!immediate) await wait(delayMs);
      if (current !== revision) return null;
      if (input.length < suggestMinLength) {
        held = new Map();
        session = null;
        return [];
      }
      const next: typeof held = new Map();
      let answered = false;
      if (!off)
        try {
          const places = await loaded();
          session ??= places.newSession();
          const predictions = await places.suggestions({
            input,
            sessionToken: session,
            ...(context.bias ? { locationBias: context.bias } : {}),
            ...(context.country && /^[a-z]{2}$/i.test(context.country)
              ? { region: context.country.toLowerCase() }
              : {}),
          });
          for (const prediction of predictions.slice(0, 8)) {
            const main = plain(prediction.main, 160);
            if (!main || !prediction.placeId || next.has(`google:${prediction.placeId}`)) continue;
            const suggestion = {
              id: `google:${prediction.placeId}`,
              main,
              secondary: plain(prediction.secondary, 200) ?? "",
            };
            next.set(suggestion.id, { suggestion, prediction });
          }
          answered = true;
        } catch {
          // Not loaded, or refused (key, referrer, API not enabled): the older search answers.
          off = true;
          session = null;
        }
      if (!answered && input.length >= 3) {
        for (const result of await photon.search(input, new AbortController().signal)) {
          const suggestion = { id: `photon:${result.id}`, main: result.label, secondary: "" };
          next.set(suggestion.id, {
            suggestion,
            choice: {
              point: { latitude: result.point.latitude, longitude: result.point.longitude },
              label: result.label,
              addressLine: result.addressLine,
              city: result.city,
              countryCode: result.countryCode,
              viewport: null,
            },
          });
        }
      }
      if (current !== revision) return null;
      held = next;
      return [...next.values()].map((entry) => entry.suggestion);
    },
    /** The place behind a suggestion of the last list. Ends the session. */
    async choose(id: string): Promise<PlaceChoice> {
      const entry = held.get(id);
      if (!entry) throw new Error("unknown_suggestion");
      revision++;
      if ("choice" in entry) return entry.choice;
      // The fetch closes the session whatever it answers; the next search opens a new one.
      session = null;
      const choice = placeChoice(await entry.prediction.fetchFields(placeFields), entry.suggestion);
      if (!choice) throw new Error("place_without_location");
      return choice;
    },
    /** The address at a point: Google's Geocoder, or the older search when Google is off. */
    async reverse(position: LocationPoint, signal: AbortSignal): Promise<PlaceAddress | null> {
      if (!off)
        try {
          const places = await loaded();
          const results = readGeocoderResults(
            await places.geocode({
              location: { lat: position.latitude, lng: position.longitude },
            }),
          );
          const best = results.find((result) => !result.types.includes("plus_code"));
          return best ? placeAddress(best.components, best.formatted) : null;
        } catch {
          off = true;
          session = null;
        }
      return photon.reverse(position, signal);
    },
    /** Drops whatever is still on its way. */
    cancel() {
      revision++;
    },
  };
}

/**
 * The area to show for a chosen place: a city, a region or a country is shown whole; a house or
 * a street is small enough that the usual close-up of its point serves better.
 */
export function areaToShow(viewport: Bounds | null): Bounds | null {
  if (!viewport) return null;
  const tall = Math.abs(viewport.north - viewport.south);
  const wide = Math.abs(viewport.east - viewport.west);
  return tall > 0.02 || wide > 0.02 ? viewport : null;
}
