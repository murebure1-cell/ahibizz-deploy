import { type BusinessDetails, businessTimeLabel } from "./business-details";
import { hoursNow } from "./business-hours";
import { msg } from "./i18n/translate";
import { messageLink } from "./messaging";

/**
 * Pure helpers for the web home's cards (canvas Početna web, 2026-12-01): the open-status pill,
 * the two buttons of a compact card and the initials in place of a logo.
 */

export type OpenPillState =
  | { open: true; text: "Otvoreno" }
  | { open: true; text: "Otvoreno do {time}"; time: string }
  | { open: false; text: "Otvara u {time}"; time: string }
  | { open: false; text: "Zatvoreno" };

/** What the pill says at `now`; null when the business gave no hours (the pill is not drawn). */
export function openPillState(
  details: BusinessDetails | null | undefined,
  now: Date,
): OpenPillState | null {
  const state = hoursNow(details, now);
  if (!state) return null;
  if (state.open)
    return state.closesAt === null
      ? { open: true, text: msg("Otvoreno") }
      : { open: true, text: msg("Otvoreno do {time}"), time: businessTimeLabel(state.closesAt) };
  return state.opensAt === null
    ? { open: false, text: msg("Zatvoreno") }
    : { open: false, text: msg("Otvara u {time}"), time: businessTimeLabel(state.opensAt) };
}

export type HomeCardAction = {
  kind: "message" | "book" | "enquiry";
  label: string;
  href: string;
};

/**
 * A compact card's two buttons: "Poruka" to the business's messages, then "Zakaži" to the
 * profile's appointments when the business takes bookings, otherwise "Pošalji upit" to the same
 * messages. Nothing is booked or sent from the home page.
 */
export function homeCardActions(business: {
  id: string;
  bookable?: boolean;
}): [HomeCardAction, HomeCardAction] {
  const messages = messageLink({ kind: "business", targetId: business.id });
  return [
    { kind: "message", label: msg("Poruka"), href: messages },
    business.bookable === true
      ? {
          kind: "book",
          label: msg("Zakaži"),
          href: `/djelatnosti/${encodeURIComponent(business.id)}#business-appointments`,
        }
      : { kind: "enquiry", label: msg("Pošalji upit"), href: messages },
  ];
}

/** Two letters from a business name, for a card without a logo ("Mesnica Kapija" → "MK"). */
export function businessInitials(title: string): string {
  const letters = title
    .trim()
    .split(/\s+/)
    .map((word) => [...word].find((character) => /\p{L}|\p{N}/u.test(character)) ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("");
  return letters.toLocaleUpperCase("bs") || "A";
}

/**
 * The quiet line under a web row's heading, only where it is true: the rows are newest first,
 * so no row claims "best rated", and Mesnice names the place only once one was chosen. It never
 * says "near you": the row is read by place, not by the visitor's position.
 */
export function homeRowSubtitle(
  id: string,
  href: string,
): { text: "Svježe meso u mjestu {place}"; place: string } | null {
  if (id !== "butchers") return null;
  const place = new URLSearchParams(href.split("?")[1] ?? "").get("mjesto")?.trim();
  return place ? { text: msg("Svježe meso u mjestu {place}"), place } : null;
}

/** "Najbolje ocijenjeno": the three best rated that have a photograph; more ratings win a tie. */
export function bestRated<
  T extends { image?: unknown; gallery?: unknown[]; reviews?: { count: number; sum: number } },
>(businesses: readonly T[]): T[] {
  const rating = ({ reviews }: T) => (reviews?.count ? reviews.sum / reviews.count : 0);
  return businesses
    .filter((business) => rating(business) > 0 && (business.image || business.gallery?.length))
    .sort((a, b) => rating(b) - rating(a) || (b.reviews?.count ?? 0) - (a.reviews?.count ?? 0))
    .slice(0, 3);
}
