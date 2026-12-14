import { dateKey } from "./booking-time";
import { msg } from "./i18n/translate";

/** The three kinds of appointment a person holds, and the word each has in an address. */
export const appointmentKindWords = {
  service: "usluga",
  rental: "najam",
  stay: "boravak",
} as const;
export type AppointmentKind = keyof typeof appointmentKindWords;
export type AppointmentStatus = "requested" | "confirmed" | "declined" | "cancelled" | "completed";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The address of one appointment's own screen, opened from its card in "Termini". */
export function appointmentPath(kind: AppointmentKind, id: string): string {
  return `/nalog/termini/${appointmentKindWords[kind]}/${id}`;
}

/** Reads the two parts of that address; null for anything that is not one. */
export function readAppointmentAddress(
  word: unknown,
  id: unknown,
): { kind: AppointmentKind; id: string } | null {
  if (typeof word !== "string" || typeof id !== "string" || !uuid.test(id)) return null;
  const kind = (Object.keys(appointmentKindWords) as AppointmentKind[]).find(
    (key) => appointmentKindWords[key] === word,
  );
  return kind ? { kind, id: id.toLowerCase() } : null;
}

/** One appointment of the signed-in person, as its own screen shows it. */
export type CustomerAppointment = {
  id: string;
  kind: AppointmentKind;
  status: AppointmentStatus;
  version: number;
  businessId: string;
  businessTitle: string;
  /** The service, the vehicle or the unit, as named when the request was sent. */
  name: string | null;
  /** Instants for a service and a vehicle; calendar days (YYYY-MM-DD) for a stay. */
  startsAt: string;
  endsAt: string;
  timezone: string;
  /** The price of the service, or the total of the stay or the rental, in feninga. */
  amountMinor: number;
  durationMinutes: number | null;
  staffName: string | null;
  womenOnly: boolean;
  /** Who comes to a stay; null for a service, a vehicle and a stay asked for before the count. */
  guests: { adults: number; children: number } | null;
  /**
   * A stay's rule of cancelling as the business stated it when the request was sent: until how
   * many days before arrival (0 is the arrival day) and the business's own note. Null where it
   * stated none. The app does not carry it out; `appointmentActions` decides as before.
   */
  cancelRule: { days: number; note: string | null } | null;
  /** Where the business is, while its profile is public; null once it is not. */
  place: {
    addressLine: string | null;
    city: string | null;
    latitude: number | null;
    longitude: number | null;
    /** The name of its main category, for the sign in the pin. */
    categoryName: string | null;
  } | null;
};

/**
 * What can be done with an appointment now, by the rules its card in "Termini" follows: a person
 * gives up what waits or is agreed while it has not begun (a stay through its arrival day), the
 * way there is worth showing until it is over, and a review is offered once it was held.
 */
export function appointmentActions(
  appointment: Pick<
    CustomerAppointment,
    "kind" | "status" | "startsAt" | "endsAt" | "timezone" | "place"
  >,
  now: Date,
): { cancel: boolean; directions: boolean; review: boolean; over: boolean } {
  const live = appointment.status === "requested" || appointment.status === "confirmed";
  let begun: boolean;
  let over: boolean;
  if (appointment.kind === "stay") {
    const today = dateKey(now, appointment.timezone);
    begun = appointment.startsAt < today;
    over = appointment.endsAt <= today;
  } else {
    begun = Date.parse(appointment.startsAt) <= now.getTime();
    over = Date.parse(appointment.endsAt) <= now.getTime();
  }
  const located =
    appointment.place?.latitude !== null &&
    appointment.place?.latitude !== undefined &&
    appointment.place.longitude !== null;
  return {
    cancel: live && !begun,
    directions: live && !over && located,
    review: appointment.status === "completed" || (appointment.status === "confirmed" && over),
    over: over || !live,
  };
}

/** The question asked before an appointment is given up, and what giving it up means. */
export const cancelTexts: Record<AppointmentKind, { question: string; note: string }> = {
  service: {
    question: msg("Otkazati termin?"),
    note: msg(
      "Termin se oslobađa za druge. Otkazivanje se ne može vratiti, ali možeš poslati novi zahtjev.",
    ),
  },
  rental: {
    question: msg("Otkazati najam?"),
    note: msg(
      "Vozilo se oslobađa za druge. Otkazivanje se ne može vratiti, ali možeš poslati novi zahtjev.",
    ),
  },
  stay: {
    question: msg("Otkazati boravak?"),
    note: msg(
      "Jedinica se oslobađa za druge goste. Otkazivanje se ne može vratiti, ali možeš poslati novi zahtjev.",
    ),
  },
};
export const cancelConfirm = msg("Da, otkaži");
export const cancelKeep = msg("Ne, zadrži");
