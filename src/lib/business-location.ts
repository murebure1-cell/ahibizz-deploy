/** Coordinates are never coerced from strings or completed with zero defaults. */
export type LocationPoint = Readonly<{
  latitude: number;
  longitude: number;
  /** Browser-reported horizontal accuracy in metres, when actually supplied. */
  accuracy?: number;
}>;

export type BusinessLocationResult = Readonly<{
  id: string;
  label: string;
  addressLine: string | null;
  city: string | null;
  countryCode: string | null;
  point: LocationPoint;
  /**
   * How fine the result is, for the administration's "Tačke na mapi" (lib/map-points.ts):
   * "house" is an address with a house number on a named street, "street" a street itself,
   * "other" anything coarser or unknown (a settlement, district, region, country, a place
   * without an address). An unknown kind is never read as an address.
   */
  level: "house" | "street" | "other";
  /** The street's name, when the result is an address on one or the street itself. */
  street: string | null;
  /** The settlement, district and municipality the provider names, for comparing a city. */
  places: readonly string[];
}>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isLocationPoint(value: unknown): value is LocationPoint {
  return (
    record(value) &&
    typeof value.latitude === "number" &&
    Number.isFinite(value.latitude) &&
    value.latitude >= -90 &&
    value.latitude <= 90 &&
    typeof value.longitude === "number" &&
    Number.isFinite(value.longitude) &&
    value.longitude >= -180 &&
    value.longitude <= 180 &&
    (value.accuracy === undefined ||
      (typeof value.accuracy === "number" &&
        Number.isFinite(value.accuracy) &&
        value.accuracy >= 0))
  );
}

/** Read a stored pair or browser position; an unknown/incomplete pair remains null. */
export function initialLocationPoint(
  latitude: unknown,
  longitude: unknown,
  accuracy?: unknown,
): LocationPoint | null {
  const point = { latitude, longitude, ...(accuracy === undefined ? {} : { accuracy }) };
  if (!isLocationPoint(point)) return null;
  return { ...point };
}

/** True when the stored pair is a real point on the map; zero is a point, null is not. */
export function hasMapPoint(value: { latitude: unknown; longitude: unknown }): boolean {
  return initialLocationPoint(value.latitude, value.longitude) !== null;
}

type ListingStatus = "draft" | "pending" | "published" | "archived";
type Coordinates = { latitude: unknown; longitude: unknown; addressLine?: unknown };
/** A typed street address: something more than blanks. */
export function hasTypedAddress(value: { addressLine?: unknown }): boolean {
  return typeof value.addressLine === "string" && value.addressLine.trim().length > 0;
}
/**
 * The owner's rule of 2026-11-30: a business is published only with a point on the map. Since
 * 2026-12-03 it may go to review without one when its address is typed, so a map that does not
 * load is no dead end: the administration sets the point before publishing (for example in
 * /administracija/lokacije). A business that is already in review or published may not lose its
 * point in an edit, but one published before this rule without a point stays published and
 * editable. Returns true when the change must be refused.
 */
export function mapPointRefused(change: {
  from: ListingStatus;
  to: ListingStatus;
  before: Coordinates;
  next: Coordinates;
}): boolean {
  if (hasMapPoint(change.next)) return false;
  if (change.to !== "pending" && change.to !== "published") return false;
  if (change.from === change.to)
    return (
      hasMapPoint(change.before) ||
      (change.to === "pending" && hasTypedAddress(change.before) && !hasTypedAddress(change.next))
    );
  if (change.to === "pending") return !hasTypedAddress(change.next);
  return true;
}

/**
 * What "Koristi moju lokaciju" does to the address fields: an empty address takes the one found
 * for the position; a typed one is kept, and the found one is only offered ("Zamijeni adresu").
 */
export function addressAfterLocate(
  typed: string,
  found: string | null | undefined,
): { address: string; offer: string | null } {
  const candidate = found?.trim() ?? "";
  if (!typed.trim()) return { address: candidate, offer: null };
  return {
    address: typed,
    offer: candidate && candidate !== typed.trim() ? candidate : null,
  };
}

/** Provider labels are bounded plain text, never HTML. Do not render them with innerHTML. */
function providerText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const bounded = Array.from(value).slice(0, 4096).join("");
  const plain = bounded.replace(/<[^>]*>/g, " ").replace(/[<>]/g, "");
  const safe = Array.from(plain)
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;
      return code < 32 ||
        (code >= 127 && code <= 159) ||
        (code >= 0x202a && code <= 0x202e) ||
        (code >= 0x2066 && code <= 0x2069)
        ? " "
        : character;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(safe).slice(0, max).join("").trim() || null;
}

function countryCode(value: unknown): string | null {
  if (typeof value !== "string" || !/^[a-z]{2}$/i.test(value.trim())) return null;
  return value.trim().toUpperCase();
}

function resultId(
  properties: Record<string, unknown>,
  point: LocationPoint,
  label: string,
): string {
  const type = typeof properties.osm_type === "string" ? properties.osm_type.toUpperCase() : "";
  const value = properties.osm_id;
  const id =
    typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? String(value) : value;
  if (["N", "W", "R"].includes(type) && typeof id === "string" && /^[1-9][0-9]{0,19}$/.test(id))
    return `osm:${type}:${id}`;
  return `point:${point.longitude},${point.latitude}:${Array.from(label).slice(0, 80).join("")}`;
}

/** Photon GeoJSON positions are [longitude, latitude], not the UI's named pair. */
export function parsePhotonResults(input: unknown): BusinessLocationResult[] {
  if (!record(input) || input.type !== "FeatureCollection" || !Array.isArray(input.features))
    return [];
  const results: BusinessLocationResult[] = [];
  const seen = new Set<string>();
  // Bound both accepted results and malformed provider entries inspected.
  for (const feature of input.features.slice(0, 100)) {
    if (
      !record(feature) ||
      feature.type !== "Feature" ||
      !record(feature.geometry) ||
      feature.geometry.type !== "Point" ||
      !record(feature.properties)
    )
      continue;
    const coordinates = feature.geometry.coordinates;
    if (
      !Array.isArray(coordinates) ||
      coordinates.length < 2 ||
      coordinates.length > 3 ||
      coordinates.some((value) => typeof value !== "number" || !Number.isFinite(value))
    )
      continue;
    const point = initialLocationPoint(coordinates[1], coordinates[0]);
    if (!point) continue;
    const properties = feature.properties;
    const street = providerText(properties.street, 180);
    const house = providerText(properties.housenumber, 20);
    const addressLine = street
      ? providerText([street, house].filter(Boolean).join(" "), 200)
      : null;
    const settlement =
      properties.osm_key === "place" &&
      typeof properties.osm_value === "string" &&
      ["city", "town", "village", "hamlet"].includes(properties.osm_value);
    const city =
      providerText(properties.city, 100) ??
      (settlement ? providerText(properties.name, 100) : null);
    const parts = [
      providerText(properties.name, 160),
      addressLine,
      city,
      providerText(properties.state, 100),
      providerText(properties.country, 100),
    ];
    const unique = new Map<string, string>();
    for (const part of parts)
      if (part && !unique.has(part.toLowerCase())) unique.set(part.toLowerCase(), part);
    const label = providerText([...unique.values()].join(", "), 240);
    if (!label) continue;
    // Photon names the kind in "type"; an older answer without it is read from its own fields.
    const kind = typeof properties.type === "string" ? properties.type : null;
    const level =
      street && house && (kind === "house" || kind === null)
        ? "house"
        : kind === "street" || (kind === null && properties.osm_key === "highway")
          ? "street"
          : "other";
    const places = [
      city,
      providerText(properties.district, 100),
      providerText(properties.locality, 100),
      providerText(properties.county, 100),
    ].filter((place): place is string => place !== null);
    const id = resultId(properties, point, label);
    if (seen.has(id)) continue;
    seen.add(id);
    results.push({
      id,
      label,
      addressLine,
      city,
      countryCode: countryCode(properties.countrycode),
      point,
      level,
      street: street ?? (level === "street" ? providerText(properties.name, 180) : null),
      places: [...new Set(places)],
    });
    if (results.length === 10) break;
  }
  return results;
}
