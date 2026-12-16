import type { Translate } from "../../lib/i18n/translate";
import type { RentalVehicle } from "../../lib/rentals";
import type { StayUnit } from "../../lib/stays";
import {
  doorsLabel,
  stayAmenityLabels,
  vehicleBodyLabels,
  vehicleExtraLabels,
} from "../../lib/unit-choices";
import { rentalFuels, rentalGears } from "../rentals/rental-labels";
import { bedsText, unitKinds } from "../stays/stay-labels";

/** "Dizel · Automatski · SUV", and with `full` also doors, seats and extras. */
export function vehicleFacts(car: RentalVehicle, t: Translate, full = false) {
  const parts = [t(rentalFuels[car.fuel]), t(rentalGears[car.transmission])];
  if (car.body) parts.push(t(vehicleBodyLabels[car.body]));
  if (full) {
    if (car.doors) parts.push(t(doorsLabel, { count: car.doors }));
    parts.push(t("{count} sjedišta", { count: car.seats }));
    for (const extra of car.extras) parts.push(t(vehicleExtraLabels[extra]));
  }
  return parts.join(" · ");
}

/** "Studio · 2 kreveta", and with `full` also the amenities. */
export function unitFacts(unit: StayUnit, t: Translate, full = false) {
  const parts = [t(unitKinds[unit.type]), t(bedsText(unit.beds), { count: unit.beds })];
  if (full) for (const amenity of unit.amenities) parts.push(t(stayAmenityLabels[amenity]));
  return parts.join(" · ");
}
