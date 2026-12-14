import type { UnitAllowance } from "./packages";
import type { StayRules } from "./stay-rules";
export type StayUnit = {
  id: string;
  businessId: string;
  name: string;
  type: "room" | "apartment";
  beds: number;
  /** "Najviše osoba": how many people the unit takes; null where the owner set no limit. */
  maxGuests: number | null;
  description: string | null;
  photoSlots: number[];
  priceMinor: number;
  enabled: boolean;
  version: number;
};
export type StayUnitInput = Omit<
  StayUnit,
  "id" | "businessId" | "version" | "photoSlots" | "maxGuests"
> & {
  id?: string;
  expectedVersion: number;
  photoSlots?: number[];
  /** Left out: the unit keeps the limit it has. Null: no limit. */
  maxGuests?: number | null;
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
  /** Who comes; null for a period closed by hand and for a request sent before the count. */
  adults: number | null;
  children: number | null;
  /**
   * The business's cancellation rule as the guest was shown it when the request was sent: until
   * how many days before arrival (0 is the arrival day), and the business's note. Null where the
   * business had none.
   */
  cancelDays: number | null;
  cancelNote: string | null;
};
export type StayCatalog = {
  eligible: boolean;
  timezone: string;
  units: StayUnit[];
  /** The business's house rules and cancellation rule; null while it has entered none. */
  rules: StayRules | null;
  upcoming?: StayBooking[];
  /** Owner's view only: how many this business may list under its owner's package. */
  allowance?: UnitAllowance;
};
export type StayRequestInput = StayInterval & {
  requestId: string;
  expectedUnitVersion: number;
  /** Who comes: asked of every guest's request, never sent with a period closed by hand. */
  adults?: number;
  children?: number;
  /** The version of the rules the guest was shown (0: none), so a changed rule is read again. */
  expectedRulesVersion?: number;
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

/** The most people one request may name where the unit sets no limit of its own. */
export const stayGuestCeiling = 99;

/** How many people the unit takes: its own limit, or the technical ceiling. */
export function stayGuestLimit(unit: Pick<StayUnit, "maxGuests">) {
  return unit.maxGuests ?? stayGuestCeiling;
}

/**
 * Whether a count of guests can be asked of a unit: whole numbers, at least one adult, no fewer
 * than no children, and together no more than the unit takes. The server decides by the same rule.
 */
export function stayGuestsFit(adults: number, children: number, limit: number) {
  return (
    Number.isInteger(adults) &&
    Number.isInteger(children) &&
    adults >= 1 &&
    children >= 0 &&
    adults + children <= Math.min(limit, stayGuestCeiling)
  );
}
