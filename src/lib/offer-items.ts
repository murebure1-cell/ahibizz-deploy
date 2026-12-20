import type { PackageId } from "./packages";

/** "Ponuda" of a business (2026-12-18): a product is asked about, an add-on goes with a unit. */
export type OfferItemKind = "product" | "addon";
export const OFFER_PRICE_UNITS = ["piece", "day", "hour", "night"] as const;
export type OfferPriceUnit = (typeof OFFER_PRICE_UNITS)[number];
export const offerDescriptionMin = 20;

export type OfferItem = {
  id: string;
  kind: OfferItemKind;
  name: string;
  description: string;
  /** Gallery slots of the business, in order; the first is the cover. */
  photoSlots: number[];
  priceMinor: number;
  priceUnit: OfferPriceUnit;
  /** Vehicle, stay unit or booking service ids; empty for a product. */
  appliesTo: string[];
  enabled: boolean;
  /** "50 ml": how much of a product the price is for (0121); a product's only, null without. */
  quantity?: string | null;
  version: number;
};
export type OfferItemInput = Omit<OfferItem, "id" | "version"> & {
  id?: string;
  expectedVersion: number;
};

/** Products and add-ons together, per business (the owner's limits of 2026-12-16). */
export const offerItemLimits: Record<PackageId, number> = { basic: 3, startup: 10, business: 20 };

/** An add-on as a rental, stay or booking request keeps it: its own copy, priced for that request. */
export type RequestAddon = {
  id: string;
  name: string;
  priceMinor: number;
  priceUnit: OfferPriceUnit;
  quantity: number;
  /** How many of it were asked for (1 to 9); requests from before 0122 carry none and mean one. */
  count?: number;
  /** priceMinor × quantity × count. */
  totalMinor: number;
};
/** The add-ons of a request as sent: ids, or ids each with a count. Never mixed. */
export type AddonChoices = string[] | { id: string; count: number }[];
