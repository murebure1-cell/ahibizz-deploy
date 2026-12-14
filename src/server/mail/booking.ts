import { accountSectionPath } from "../../lib/account-return";
import { accountShortcuts } from "../../lib/account-shortcuts";
import { type CalendarKind, ownerCalendarPath } from "../../lib/business-today";
import { renderAhiEmail } from "./layout";

/**
 * The texts of every mail about a service appointment, a vehicle rental or a stay. The samples at
 * /administracija/emailovi and the mails really sent both render through `bookingMailContent`,
 * so what the administration sees is what a person receives.
 */
export type BookingMailEvent =
  | "owner-requested"
  | "customer-requested"
  | "customer-confirmed"
  | "customer-declined"
  | "customer-cancelled"
  | "owner-cancelled"
  | "customer-completed";
export type BookingMailDetail = Readonly<{ label: string; value: string }>;

type BookingCopy = Readonly<{
  group: string;
  request: string;
  confirmed: string;
  declined: string;
  cancelled: string;
  /** What is booked, as the object of "otkazao": termin, najam or boravak. */
  booked: string;
  customerRole: string;
}>;

export const bookingCopy: Readonly<Record<CalendarKind, BookingCopy>> = {
  service: {
    group: "Termini",
    request: "Novi zahtjev za termin",
    confirmed: "Termin je potvrđen",
    declined: "Zahtjev za termin je odbijen",
    cancelled: "Termin je otkazan",
    booked: "termin",
    customerRole: "Korisnik",
  },
  rental: {
    group: "Najam vozila",
    request: "Novi zahtjev za najam vozila",
    confirmed: "Najam je potvrđen",
    declined: "Zahtjev za najam je odbijen",
    cancelled: "Najam je otkazan",
    booked: "najam",
    customerRole: "Korisnik",
  },
  stay: {
    group: "Smještaj",
    request: "Novi zahtjev za smještaj",
    confirmed: "Boravak je potvrđen",
    declined: "Zahtjev za smještaj je odbijen",
    cancelled: "Boravak je otkazan",
    booked: "boravak",
    customerRole: "Gost",
  },
};

/** The heading (and, with "— AhiBizz", the subject) and the first line of each mail. */
export function bookingMailCopy(category: CalendarKind, event: BookingMailEvent) {
  const copy = bookingCopy[category];
  switch (event) {
    case "owner-requested":
      return {
        title: copy.request,
        intro: "U kalendaru možeš pregledati zahtjev, potvrditi ga ili odbiti.",
      };
    case "customer-requested":
      return {
        title: "Zahtjev je poslan vlasniku",
        intro: "Zahtjev je zaprimljen i čeka potvrdu vlasnika.",
      };
    case "customer-confirmed":
      return { title: copy.confirmed, intro: "Vlasnik je potvrdio tvoj zahtjev." };
    case "customer-declined":
      return { title: copy.declined, intro: "Vlasnik je odbio tvoj zahtjev." };
    case "customer-cancelled":
      return {
        title: copy.cancelled,
        intro: `Vlasnik je otkazao prethodno potvrđeni ${copy.booked}.`,
      };
    case "owner-cancelled":
      return {
        title: `${copy.customerRole} je otkazao ${copy.booked}`,
        intro: "Otkazivanje je zabilježeno u tvom kalendaru.",
      };
    case "customer-completed":
      return { title: "Termin je održan", intro: "Vlasnik je označio termin kao održan." };
  }
}

export function bookingMailRecipient(category: CalendarKind, event: BookingMailEvent) {
  return event.startsWith("owner-") ? "Vlasnik" : bookingCopy[category].customerRole;
}

export function bookingMailAction(event: BookingMailEvent) {
  return event.startsWith("owner-") ? "Otvori kalendar" : "Moji termini";
}

/** The page the button opens: the owner's calendar, or the customer's "Moji termini". */
export function bookingMailPath(
  category: CalendarKind,
  event: BookingMailEvent,
  businessId: string,
  day?: string,
) {
  if (event.startsWith("owner-"))
    return ownerCalendarPath({
      kind: category,
      businessId,
      ...(category === "service" && day ? { day } : {}),
    });
  return event === "customer-confirmed" || event === "customer-requested"
    ? accountSectionPath("appointments")
    : accountShortcuts.appointmentHistory;
}

export function bookingMailContent({
  category,
  event,
  url,
  details,
}: {
  category: CalendarKind;
  event: BookingMailEvent;
  url: string;
  details: readonly BookingMailDetail[];
}) {
  const { title, intro } = bookingMailCopy(category, event);
  return renderAhiEmail({
    subject: `${title} — AhiBizz`,
    title,
    intro,
    actionLabel: bookingMailAction(event),
    url,
    details,
  });
}

/**
 * Which mail a committed booking change sends, if any. `ownerSide` and `action` come from the
 * account_activity row the change made (migration 0048), which already names its one recipient:
 * the other party, never the person who acted. A request the owner cancels before deciding on it
 * reads to the customer as declined: there was no confirmed appointment to cancel.
 */
export function bookingMailEvent(
  action: string,
  ownerSide: boolean,
  previousStatus: string | null,
): BookingMailEvent | null {
  if (ownerSide) {
    if (action === "request") return "owner-requested";
    if (action === "cancel") return "owner-cancelled";
    return null;
  }
  if (action === "approve") return "customer-confirmed";
  if (action === "decline") return "customer-declined";
  if (action === "cancel")
    return previousStatus === "requested" ? "customer-declined" : "customer-cancelled";
  return null;
}

const months = [
  "januara",
  "februara",
  "marta",
  "aprila",
  "maja",
  "juna",
  "jula",
  "augusta",
  "septembra",
  "oktobra",
  "novembra",
  "decembra",
];

/** "18. juna 2027." from "2027-06-18". */
export function bookingMailDate(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return `${date}. ${months[(month ?? 1) - 1]} ${year}.`;
}

/** The day ("2027-06-18") and the time ("09:00") of an instant where the business is. */
export function bookingMailMoment(instant: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    day: `${value("year")}-${value("month")}-${value("day")}`,
    time: `${value("hour")}:${value("minute")}`,
  };
}

/** "18. juna 2027. od 10:00 do 10:45", or both days when it ends on another one. */
export function bookingMailSpan(startsAt: Date, endsAt: Date, timezone: string) {
  const start = bookingMailMoment(startsAt, timezone),
    end = bookingMailMoment(endsAt, timezone);
  const first = bookingMailDate(start.day);
  return start.day === end.day
    ? `${first} od ${start.time} do ${end.time}`
    : `${first} u ${start.time} do ${bookingMailDate(end.day)} u ${end.time}`;
}

/** "18. juna 2027. u 09:00" */
export function bookingMailAt(instant: Date, timezone: string) {
  const moment = bookingMailMoment(instant, timezone);
  return `${bookingMailDate(moment.day)} u ${moment.time}`;
}

export type BookingMailFacts =
  | Readonly<{
      category: "service";
      businessTitle: string;
      item: string;
      startsAt: Date;
      endsAt: Date;
      timezone: string;
    }>
  | Readonly<{
      category: "rental";
      businessTitle: string;
      item: string;
      startsAt: Date;
      endsAt: Date;
      timezone: string;
    }>
  | Readonly<{
      category: "stay";
      businessTitle: string;
      item: string;
      checkIn: string;
      checkOut: string;
      /** Who comes; left out for a request sent before the count was asked for. */
      guests?: { adults: number; children: number };
    }>;

/** "Odrasli: 2, djeca: 1"; children are named only when there are some. */
export function bookingMailGuests(guests: { adults: number; children: number }) {
  return guests.children > 0
    ? `Odrasli: ${guests.adults}, djeca: ${guests.children}`
    : `Odrasli: ${guests.adults}`;
}

/** The rows under the first line, as in the samples. */
export function bookingMailDetails(facts: BookingMailFacts): BookingMailDetail[] {
  const business = { label: "Djelatnost", value: facts.businessTitle };
  switch (facts.category) {
    case "service":
      return [
        business,
        { label: "Usluga", value: facts.item },
        { label: "Termin", value: bookingMailSpan(facts.startsAt, facts.endsAt, facts.timezone) },
      ];
    case "rental":
      return [
        business,
        { label: "Vozilo", value: facts.item },
        { label: "Preuzimanje", value: bookingMailAt(facts.startsAt, facts.timezone) },
        { label: "Vraćanje", value: bookingMailAt(facts.endsAt, facts.timezone) },
      ];
    case "stay":
      return [
        business,
        { label: "Smještaj", value: facts.item },
        { label: "Dolazak", value: bookingMailDate(facts.checkIn) },
        { label: "Odlazak", value: bookingMailDate(facts.checkOut) },
        ...(facts.guests ? [{ label: "Broj osoba", value: bookingMailGuests(facts.guests) }] : []),
      ];
  }
}
