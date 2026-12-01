import { businessUuid } from "./business-today";
import { helpTicketTopic } from "./help-center";
import { msg } from "./i18n/translate";

export const supportEmail = "podrska@ahibizz.com";
export const supportSubjects = {
  deletion: msg("Brisanje naloga"),
  person: msg("Lični profil"),
  business: msg("Djelatnost"),
  review: msg("Recenzija"),
  conversation: msg("Razgovor"),
  reel: msg("Reel"),
  warning: msg("Opomena"),
  help: msg("Korisnička podrška"),
} as const;
export type SupportSubject = keyof typeof supportSubjects;
export type SupportTarget = { subject: SupportSubject; reference: string };

export function supportTarget(subject: unknown, reference: unknown): SupportTarget | null {
  if (subject === "deletion") return reference === "" ? { subject, reference } : null;
  if (typeof subject !== "string" || !Object.hasOwn(supportSubjects, subject)) return null;
  if (typeof reference !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(reference)) return null;
  if (
    (subject === "reel" || subject === "warning") &&
    (reference.length !== 36 || !businessUuid(reference))
  )
    return null;
  if (subject === "help" && !helpTicketTopic(reference)) return null;
  return { subject: subject as SupportSubject, reference };
}

export function reportUrl(
  subject: Exclude<SupportSubject, "deletion" | "help">,
  reference: string,
) {
  return `/prijavi-sadrzaj?${new URLSearchParams({ vrsta: subject, oznaka: reference })}`;
}

/**
 * The title of the support request screen: a warning's "Piši podršci" is an appeal against that
 * warning (the owner's decision of 2026-12-01), not a report of content.
 */
export function supportScreenTitle(subject: SupportSubject): string {
  if (subject === "deletion") return msg("Brisanje AhiBizz naloga");
  if (subject === "reel") return msg("Prijavi Reel");
  if (subject === "warning") return msg("Žalba na opomenu");
  return msg("Prijavi sadržaj");
}
