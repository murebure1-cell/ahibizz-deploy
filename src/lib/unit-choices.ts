import { msg } from "./i18n/translate";

/**
 * Fixed choices for rent-a-car vehicles and stay units (the owner's request of 2026-12-16: the
 * owner only picks, never types). The server validates against these lists, the web forms offer
 * them, and the native app copies them. Migration 0106 holds the same values in the database.
 */
export const VEHICLE_BODIES = [
  "sedan",
  "hatchback",
  "karavan",
  "suv",
  "kombi",
  "kabriolet",
  "pickup",
] as const;
export const VEHICLE_DOORS = [2, 3, 4, 5] as const;
export const VEHICLE_EXTRAS = ["klima", "gps", "djecje_sjediste", "neograniceni_km"] as const;
export const STAY_UNIT_TYPES = [
  "room",
  "apartment",
  "studio",
  "suite",
  "penthouse",
  "house",
] as const;
export const STAY_AMENITIES = [
  "jacuzzi",
  "vlastito_kupatilo",
  "zajednicko_kupatilo",
  "balkon",
  "pogled_na_more",
  "kuhinja",
  "klima",
  "wifi",
  "parking",
  "tv",
  "kucni_ljubimci",
  "dorucak",
  "bez_alkohola",
  "smjer_kible",
] as const;
/** "Krevet" on the board Dodaj-sobu (migration 0122). */
export const STAY_BED_TYPES = ["single", "double", "twin", "bunk", "sofa"] as const;

export type VehicleBody = (typeof VEHICLE_BODIES)[number];
export type VehicleExtra = (typeof VEHICLE_EXTRAS)[number];
export type StayUnitType = (typeof STAY_UNIT_TYPES)[number];
export type StayAmenity = (typeof STAY_AMENITIES)[number];
export type StayBedType = (typeof STAY_BED_TYPES)[number];

export const vehicleBodyLabels: Record<VehicleBody, string> = {
  sedan: msg("Sedan"),
  hatchback: msg("Hečbek"),
  karavan: msg("Karavan"),
  suv: msg("SUV"),
  kombi: msg("Kombi"),
  kabriolet: msg("Kabriolet"),
  pickup: msg("Pickup"),
};
/** Use with t(doorsLabel, { count }). */
export const doorsLabel = msg("{count} vrata");
export const vehicleExtraLabels: Record<VehicleExtra, string> = {
  klima: msg("Klima"),
  gps: msg("GPS"),
  djecje_sjediste: msg("Dječije sjedište"),
  neograniceni_km: msg("Neograničeni kilometri"),
};
export const stayUnitTypeLabels: Record<StayUnitType, string> = {
  room: msg("Soba"),
  apartment: msg("Apartman"),
  studio: msg("Studio"),
  suite: msg("Suite"),
  penthouse: msg("Penthouse"),
  house: msg("Kuća"),
};
export const stayAmenityLabels: Record<StayAmenity, string> = {
  jacuzzi: msg("Džakuzi"),
  vlastito_kupatilo: msg("Vlastito kupatilo"),
  zajednicko_kupatilo: msg("Zajedničko kupatilo"),
  balkon: msg("Balkon"),
  pogled_na_more: msg("Pogled na more"),
  kuhinja: msg("Kuhinja"),
  klima: msg("Klima"),
  wifi: msg("Wi-Fi"),
  parking: msg("Parking"),
  tv: msg("TV"),
  kucni_ljubimci: msg("Kućni ljubimci dozvoljeni"),
  dorucak: msg("Doručak"),
  bez_alkohola: msg("Bez alkohola"),
  smjer_kible: msg("Smjer kible"),
};
export const stayBedTypeLabels: Record<StayBedType, string> = {
  single: msg("Jedan krevet"),
  double: msg("Bračni krevet"),
  twin: msg("Dva odvojena kreveta"),
  bunk: msg("Krevet na sprat"),
  sofa: msg("Kauč na razvlačenje"),
};

/**
 * A list of choices as sent: only allowed values, each once. Returned in the list's own order,
 * so the same choice is always stored the same way. Null when the value is not such a list.
 */
export function choiceList<const T extends readonly string[]>(
  value: unknown,
  allowed: T,
): T[number][] | null {
  if (
    !Array.isArray(value) ||
    value.some((v) => typeof v !== "string" || !allowed.includes(v)) ||
    new Set(value).size !== value.length
  )
    return null;
  return allowed.filter((v) => value.includes(v));
}
