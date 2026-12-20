import type { AddonChoices, RequestAddon } from "./offer-items";
import type { UnitAllowance } from "./packages";
import type { VehicleBody, VehicleExtra } from "./unit-choices";
export const RENTAL_BRANDS = [
  "Audi",
  "BMW",
  "Citroën",
  "Cupra",
  "Dacia",
  "Fiat",
  "Ford",
  "Honda",
  "Hyundai",
  "Jeep",
  "Kia",
  "Land Rover",
  "Lexus",
  "Mazda",
  "Mercedes-Benz",
  "MINI",
  "Mitsubishi",
  "Nissan",
  "Opel",
  "Peugeot",
  "Renault",
  "SEAT",
  "Škoda",
  "Suzuki",
  "Tesla",
  "Toyota",
  "Volkswagen",
  "Volvo",
  "Ostalo",
] as const;

export type RentalVehicle = {
  id: string;
  businessId: string;
  name: string;
  brand: string;
  model: string;
  year: number | null;
  seats: number;
  fuel: "petrol" | "diesel" | "hybrid" | "electric";
  transmission: "manual" | "automatic";
  body: VehicleBody | null;
  doors: number | null;
  extras: VehicleExtra[];
  description: string | null;
  /** The first of photoSlots, kept for clients that know only one photo. */
  photoSlot: number | null;
  /** Up to eight gallery slots in their order (2026-12-18). */
  photoSlots: number[];
  priceMinor: number;
  priceUnit: "hour" | "day";
  enabled: boolean;
  version: number;
};
/** Body, doors and extras are optional: a client that does not send them keeps what is stored. */
export type RentalVehicleInput = Omit<
  RentalVehicle,
  "id" | "businessId" | "version" | "photoSlot" | "photoSlots" | "body" | "doors" | "extras"
> & {
  id?: string;
  expectedVersion: number;
  photoSlot?: number | null;
  photoSlots?: number[];
  body?: VehicleBody | null;
  doors?: number | null;
  extras?: VehicleExtra[];
};
export type RentalCatalog = {
  eligible: boolean;
  timezone: string;
  vehicles: RentalVehicle[];
  upcoming?: RentalBooking[];
  /** Owner's view only: up to 50 requests that are no longer open, newest first ("Ranije"). */
  history?: RentalBooking[];
  /** Owner's view only: how many this business may list under its owner's package. */
  allowance?: UnitAllowance;
};
export type RentalInterval = { startsAt: string; endsAt: string };
export type RentalBooking = RentalInterval & {
  id: string;
  businessId: string;
  businessTitle: string;
  vehicleId: string;
  vehicleName: string;
  timezone: string;
  kind: "customer" | "block";
  status: "requested" | "confirmed" | "declined" | "cancelled";
  version: number;
  customerName: string | null;
  totalMinor: number;
  /** Add-ons chosen in the request, each as the request keeps it; the total includes them. */
  addons?: RequestAddon[];
  /** The vehicle's first gallery photo as it is now, or null; every server read carries it. */
  photoSlot?: number | null;
};
export type RentalRequestInput = RentalInterval & {
  requestId: string;
  expectedVehicleVersion: number;
  addons?: AddonChoices;
};
export type RentalDecisionInput = {
  action: "approve" | "decline" | "cancel";
  expectedVersion: number;
};

/** Price per started elapsed hour or started 24-hour period, including across DST. */
export function rentalQuote(
  priceMinor: number,
  priceUnit: RentalVehicle["priceUnit"],
  startsAt: string,
  endsAt: string,
): number {
  const duration = Date.parse(endsAt) - Date.parse(startsAt);
  return Math.ceil(duration / (priceUnit === "hour" ? 3_600_000 : 86_400_000)) * priceMinor;
}
