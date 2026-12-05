import { hasMapPoint } from "./business-location";
import { msg } from "./i18n/translate";

/**
 * What a business still lacks to be a complete profile (the owner's decision of 2026-12-03).
 * One list, read in three places so they never disagree: the e-mail to a pre-registered person
 * ("Šta još treba dopuniti"), the administration's preview of that e-mail, and the checklist the
 * business's owner sees on the business until nothing is left.
 *
 * It refuses nothing. The rules that do refuse stay where they are: a title and a category to
 * save, and a point on the map to send a business for review (`mapPointRefused`). A business the
 * administration published without some of this is shown as it is: without a point it is simply
 * not on the map, and without a picture its card shows the monogram.
 */
export const businessGaps = [
  "address",
  "mapPoint",
  "cover",
  "logo",
  "phone",
  "description",
  "hours",
  "subcategory",
] as const;
export type BusinessGap = (typeof businessGaps)[number];

/** The name of each item as it stands in a list, in Bosnian; translated where it is shown. */
export const businessGapLabel: Record<BusinessGap, string> = {
  address: msg("adresa"),
  mapPoint: msg("tačka na mapi"),
  cover: msg("naslovna slika"),
  logo: msg("logo"),
  phone: msg("telefon"),
  description: msg("opis"),
  hours: msg("radno vrijeme"),
  subcategory: msg("potkategorija"),
};

export type CompletenessFacts = {
  addressLine: string | null;
  city: string | null;
  latitude: unknown;
  longitude: unknown;
  contactPhone: string | null;
  description: string | null;
  subcategoryId: string | null;
  /** Whether the business's main category has subcategories to choose from. */
  categoryHasSubcategories: boolean;
  hasLogo: boolean;
  hasCover: boolean;
  /** Whether working hours are entered (directory_business_details.hours). */
  hasHours: boolean;
};

const filled = (value: string | null | undefined) =>
  typeof value === "string" && value.trim() !== "";

/** What is missing, in the fixed order of `businessGaps`; empty when the profile is complete. */
export function missingBusinessParts(facts: CompletenessFacts): BusinessGap[] {
  const missing: Record<BusinessGap, boolean> = {
    // An address is the street and the place together.
    address: !filled(facts.addressLine) || !filled(facts.city),
    mapPoint: !hasMapPoint(facts),
    cover: !facts.hasCover,
    logo: !facts.hasLogo,
    phone: !filled(facts.contactPhone),
    description: !filled(facts.description),
    hours: !facts.hasHours,
    // A main category without subcategories asks for none.
    subcategory: facts.categoryHasSubcategories && !facts.subcategoryId,
  };
  return businessGaps.filter((gap) => missing[gap]);
}

/** The facts of a business as the directory's own answer carries them. */
export function completenessOfBusiness(
  business: {
    addressLine: string | null;
    city: string | null;
    latitude: unknown;
    longitude: unknown;
    contactPhone: string | null;
    description: string | null;
    categoryId: string;
    subcategoryId: string | null;
    media?: { logo: unknown; cover: unknown } | null;
    details?: { hours: unknown } | null;
  },
  categories: readonly { id: string; parentId: string | null }[],
): BusinessGap[] {
  return missingBusinessParts({
    ...business,
    categoryHasSubcategories: categories.some((item) => item.parentId === business.categoryId),
    hasLogo: Boolean(business.media?.logo),
    hasCover: Boolean(business.media?.cover),
    hasHours: Array.isArray(business.details?.hours),
  });
}
