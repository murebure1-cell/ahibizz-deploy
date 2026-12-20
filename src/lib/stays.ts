import type { AddonChoices, RequestAddon } from "./offer-items";
import type { UnitAllowance } from "./packages";
import type { StayAmenity, StayBedType, StayUnitType } from "./unit-choices";
export type StayUnit = {
  id: string;
  businessId: string;
  name: string;
  type: StayUnitType;
  beds: number;
  /** "Gostiju", 1 to 20; null when the owner has not said. */
  guests: number | null;
  bedType: StayBedType | null;
  /** "Površina" in square metres, 5 to 1000. */
  areaM2: number | null;
  amenities: StayAmenity[];
  description: string | null;
  photoSlots: number[];
  priceMinor: number;
  enabled: boolean;
  version: number;
};
/**
 * Amenities, guests, the bed and the area are optional: a client that does not send one keeps
 * what is stored; null clears guests, the bed or the area.
 */
export type StayUnitInput = Omit<
  StayUnit,
  "id" | "businessId" | "version" | "photoSlots" | "amenities" | "guests" | "bedType" | "areaM2"
> & {
  id?: string;
  expectedVersion: number;
  photoSlots?: number[];
  amenities?: StayAmenity[];
  guests?: number | null;
  bedType?: StayBedType | null;
  areaM2?: number | null;
};
export type StayInterval = { checkIn: string; checkOut: string };
export type StayBooking = StayInterval & {
  id: string;
  businessId: string;
  businessTitle: string;
  unitId: string;
  unitName: string;
  timezone: string;
  kind: "customer" | "block";
  status: "requested" | "confirmed" | "declined" | "cancelled";
  version: number;
  customerName: string | null;
  totalMinor: number;
  /** Add-ons chosen in the request, each as the request keeps it; the total includes them. */
  addons?: RequestAddon[];
  /** The unit's first gallery photo as it is now, or null; every server read carries it. */
  photoSlot?: number | null;
};
export type StayCatalog = {
  eligible: boolean;
  timezone: string;
  units: StayUnit[];
  upcoming?: StayBooking[];
  /** Owner's view only: up to 50 requests that are no longer open, newest first ("Ranije"). */
  history?: StayBooking[];
  /** Owner's view only: how many this business may list under its owner's package. */
  allowance?: UnitAllowance;
};
export type StayRequestInput = StayInterval & {
  requestId: string;
  expectedUnitVersion: number;
  addons?: AddonChoices;
};
export type StayDecisionInput = {
  action: "approve" | "decline" | "cancel";
  expectedVersion: number;
};
/** Inputs are local calendar dates. UTC midnight is only used for date arithmetic. */
export function stayNights(checkIn: string, checkOut: string) {
  return (Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000;
}
export function stayQuote(priceMinor: number, checkIn: string, checkOut: string) {
  return priceMinor * stayNights(checkIn, checkOut);
}
