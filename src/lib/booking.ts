import type { BusinessBreak, BusinessClosure } from "./business-details";
import { intlLocale, type Locale } from "./i18n/locales";
import { msg } from "./i18n/translate";
import type { RequestAddon } from "./offer-items";

export type BookingWindow = { weekday: number; startMinute: number; endMinute: number };
export type BookingServiceOption = {
  id: string;
  name: string;
  durationMinutes: number;
  priceMinor: number;
  active: boolean;
  /** Shown on the service in "Ponuda" (2026-12-18). */
  description: string | null;
  /** Gallery slots of the business, in order; the first is the cover. */
  photoSlots: number[];
};
/** Description and photos are optional: a client that does not send them keeps what is stored. */
export type BookingServiceInput = Omit<
  BookingServiceOption,
  "id" | "description" | "photoSlots"
> & {
  id?: string;
  description?: string | null;
  photoSlots?: number[];
};
/**
 * A person who performs services. Everyone performs every service and all share the one calendar
 * of the business. "woman" is the owner's statement, not a verification.
 */
export type BookingStaff = { id: string; name: string; title: string | null; woman: boolean };
export type BookingStaffInput = Omit<BookingStaff, "id"> & { id?: string };
export const bookingStaffLimit = 20;
export type BookingSettings = {
  enabled: boolean;
  timezone: string;
  version: number;
  windows: BookingWindow[];
  services: BookingServiceOption[];
  /** The people in the owner's order; a removed person is not listed. */
  staff?: BookingStaff[];
  /** "Potvrđujem sama": false stores a member's request for a free slot as confirmed at once. */
  manualConfirm?: boolean;
  /** "Pauza između termina": minutes kept clear around an appointment, 0 to 60 in steps of 5. */
  bufferMinutes?: number;
};
export type BookingSettingsInput = Omit<BookingSettings, "version" | "services" | "staff"> & {
  expectedVersion: number;
  services: BookingServiceInput[];
  /** Left out, the saved people stay as they are. */
  staff?: BookingStaffInput[];
};
export type PublicBookingConfiguration = {
  enabled: boolean;
  timezone: string;
  version: number;
  services: Omit<BookingServiceOption, "active">[];
  staff?: BookingStaff[];
  /** The weekly booking windows; empty while booking is off, like breaks and closures. */
  windows?: BookingWindow[];
  manualConfirm?: boolean;
  bufferMinutes?: number;
  /** Median minutes to the owner's first answer ("Brz odgovor"), null under five inquiries. */
  replyMinutes?: number | null;
  breaks?: BusinessBreak[];
  closures?: BusinessClosure[];
};
export type BookingSlot = { startsAt: string; endsAt: string };
export type BookingStatus = "requested" | "confirmed" | "cancelled" | "completed" | "declined";
export type BookingKind = "customer" | "manual" | "block";
export type BookingAction =
  | "approve"
  | "decline"
  | "cancel"
  | "complete"
  /** The owner moves a confirmed appointment; the length stays. */
  | "reschedule"
  /** The owner offers another time for a waiting request; the member accepts or cancels. */
  | "propose"
  | "accept";
export type BookingListView = "upcoming" | "history";
/** The longest service, in minutes; an entry the owner writes in may last up to 31 days. */
export const longestService = 720;
export const longestJob = 31 * 1440;
export type BookingEntry = BookingSlot & {
  id: string;
  businessId: string;
  businessTitle: string;
  timezone: string;
  kind: BookingKind;
  serviceId: string | null;
  serviceName: string | null;
  durationMinutes: number | null;
  priceMinor: number;
  status: BookingStatus;
  version: number;
  customerId: string | null;
  clientName: string | null;
  clientEmail: string | null;
  clientPhone: string | null;
  /**
   * Who was chosen, as named and marked when the request was sent. A later change of the staff
   * list does not rewrite it.
   */
  staffId?: string | null;
  staffName?: string | null;
  staffWoman?: boolean | null;
  /** The customer asked for female staff only. */
  womenOnly?: boolean;
  /** Add-ons chosen in the request; priceMinor stays the service's own price. */
  addons?: RequestAddon[];
  /** What the member wrote with the request, or the owner with a job of hers. */
  note?: string | null;
  /** Another time the owner offered for a waiting request; it is not held. */
  proposedStartsAt?: string | null;
  proposedEndsAt?: string | null;
  /** The owner put it beside what was already at that time. */
  parallel?: boolean;
  /** Owner's calendar only: which visit of this client this is here; null when unknown. */
  visitCount?: number | null;
  /** Owner's calendar only: the photo of a member whose profile is public. */
  clientPhotoVersion?: number | null;
};
export const bookingStatusLabels: Record<BookingStatus, string> = {
  requested: msg("Čeka odobrenje"),
  confirmed: msg("Potvrđen"),
  cancelled: msg("Otkazan"),
  completed: msg("Održan"),
  declined: msg("Odbijen"),
};
/** Active appointments remain current until their exact end, including an appointment in progress. */
export function bookingIsUpcoming(
  entry: Pick<BookingEntry, "status" | "endsAt">,
  asOf: number,
): boolean {
  return (
    (entry.status === "requested" || entry.status === "confirmed") &&
    Date.parse(entry.endsAt) > asOf
  );
}
const bookingMonths = [
  "Januar",
  "Februar",
  "Mart",
  "April",
  "Maj",
  "Juni",
  "Juli",
  "August",
  "Septembar",
  "Oktobar",
  "Novembar",
  "Decembar",
] as const;

export function bookingMoney(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) return "—";
  const whole = String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${whole},${String(minor % 100).padStart(2, "0")} KM`;
}

export function bookingMonth(value: string, locale: Locale = "bs"): string {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(value) || value.startsWith("0000")) return "—";
  if (locale !== "bs")
    return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${value}-15T12:00:00Z`));
  return `${bookingMonths[Number(value.slice(5)) - 1]} ${value.slice(0, 4)}`;
}

const bookingShortDays = ["Pon", "Uto", "Sri", "Čet", "Pet", "Sub", "Ned"] as const;

/** "Čet" for a calendar day written as YYYY-MM-DD. */
export function bookingShortDay(day: string, locale: Locale = "bs"): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime())) return "—";
  if (locale === "bs") return bookingShortDays[(date.getUTCDay() + 6) % 7] ?? "—";
  return new Intl.DateTimeFormat(intlLocale[locale], { weekday: "short", timeZone: "UTC" }).format(
    date,
  );
}

/** "Čet 26. 11." for a calendar day written as YYYY-MM-DD. */
export function bookingShortDate(day: string, locale: Locale = "bs"): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(date.getTime())) return "—";
  if (locale === "bs")
    return `${bookingShortDay(day)} ${Number(day.slice(8))}. ${Number(day.slice(5, 7))}.`;
  return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
    weekday: "short",
    day: "numeric",
    month: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** One-letter weekday names from Monday, as calendars show them. */
export function bookingWeekdays(locale: Locale = "bs"): string[] {
  if (locale === "bs") return ["P", "U", "S", "Č", "P", "S", "N"];
  const format = new Intl.DateTimeFormat(intlLocale[locale], {
    weekday: "narrow",
    timeZone: "UTC",
  });
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, day) => format.format(new Date(Date.UTC(2024, 0, 1 + day))));
}

export function bookingDate(
  iso: string,
  timezone: string,
  { time = false, locale = "bs" }: { time?: boolean; locale?: Locale } = {},
): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "—";
  try {
    if (locale !== "bs")
      return new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
        timeZone: timezone,
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
        ...(time
          ? { hour: "2-digit" as const, minute: "2-digit" as const, hourCycle: "h23" as const }
          : {}),
      }).format(date);
    const values = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB-u-ca-gregory-nu-latn", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        ...(time
          ? { hour: "2-digit" as const, minute: "2-digit" as const, hourCycle: "h23" as const }
          : {}),
      })
        .formatToParts(date)
        .map((part) => [part.type, part.value]),
    );
    const label = `${values.day}. ${values.month}. ${values.year}.`;
    return time ? `${label} u ${values.hour}:${values.minute}` : label;
  } catch {
    return "—";
  }
}
