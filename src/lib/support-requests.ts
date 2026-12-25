import { businessUuid } from "./business-today";
import { helpTicketTopic } from "./help-center";
import { msg } from "./i18n/translate";
import { partnerRatingReference } from "./partnerships";

export const supportEmail = "podrska@ahibizz.com";
export const supportSubjects = {
  deletion: msg("Brisanje naloga"),
  person: msg("Lični profil"),
  business: msg("Djelatnost"),
  review: msg("Recenzija"),
  conversation: msg("Razgovor"),
  reel: msg("Reel"),
  /** A comment under a Reel (0122): the reference is the comment's id. */
  reel_comment: msg("Komentar na Reel"),
  warning: msg("Opomena"),
  /** Poslovi (0112): the reference is the ad's id, or the person's for a job profile. */
  job_ad: msg("Oglas za posao"),
  job_profile: msg("Profil za posao"),
  /** Saradnje (0113): the reference is "<partnership id>_<rater business id>". */
  partner_rating: msg("Ocjena partnera"),
  /**
   * "Zatraži verifikaciju" (0120): the reference is the asking account's id. Only
   * POST /api/support/verification writes it; it is no subject of a report or a question.
   */
  verification: msg("Zahtjev za verifikaciju"),
  help: msg("Korisnička podrška"),
} as const;
export type SupportSubject = keyof typeof supportSubjects;
/** The longest answer of the administration to a question (support_request.answer, 0134). */
export const supportAnswerLimit = 2000;
/** One question the person sent through Pomoć: open, answered, or closed without an answer. */
export type OwnQuestion = {
  id: string;
  reference: string;
  details: string;
  answer: string | null;
  askedAt: Date;
  closedAt: Date | null;
};
export type SupportTarget = {
  subject: Exclude<SupportSubject, "verification">;
  reference: string;
};

/**
 * Whether members may ask for verification. Closed by the owner on 2026-12-25 while it is still in the
 * making: `true` opens it on the web and in the app. The administration can verify a profile meanwhile.
 */
export const verificationRequestsOpen = false;

/** What the board "Verifikacija" reads: where the account stands and what is already checked. */
export type VerificationRequestState = {
  /** Whether "Zatraži verifikaciju" may be sent; while false the screen says it is in the making. */
  open: boolean;
  state: "none" | "waiting" | "verified";
  /** When the open request was sent; null unless one waits. */
  requestedAt: string | null;
  emailVerified: boolean;
  verified: boolean;
  /** Published businesses of the account: the row "Vlasništvo djelatnosti" shows above zero. */
  businesses: number;
};

export function supportTarget(subject: unknown, reference: unknown): SupportTarget | null {
  if (subject === "deletion") return reference === "" ? { subject, reference } : null;
  if (typeof subject !== "string" || !Object.hasOwn(supportSubjects, subject)) return null;
  if (subject === "verification") return null;
  if (typeof reference !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(reference)) return null;
  if (
    (subject === "reel" ||
      subject === "reel_comment" ||
      subject === "warning" ||
      subject === "job_ad") &&
    (reference.length !== 36 || !businessUuid(reference))
  )
    return null;
  if (subject === "partner_rating" && !partnerRatingReference(reference)) return null;
  if (subject === "help" && !helpTicketTopic(reference)) return null;
  return { subject: subject as SupportTarget["subject"], reference };
}

export function reportUrl(
  subject: Exclude<SupportSubject, "deletion" | "help" | "verification">,
  reference: string,
) {
  return `/prijavi-sadrzaj?${new URLSearchParams({ vrsta: subject, oznaka: reference })}`;
}

/**
 * The title of the support request screen: a warning's "Uloži žalbu" is an appeal against that
 * warning (the owner's decisions of 2026-12-01 and 2026-12-02), not a report of content. The
 * administration's queue uses the same title for it.
 */
export function supportScreenTitle(subject: SupportSubject): string {
  if (subject === "deletion") return msg("Brisanje AhiBizz naloga");
  if (subject === "reel") return msg("Prijavi Reel");
  if (subject === "warning") return msg("Žalba na opomenu");
  return msg("Prijavi sadržaj");
}

/** What the owner reads once his appeal against a warning is received. */
export const appealSentMessage = msg("Žalba je zaprimljena. Odgovor stiže na email.");

/** What one request is, in the administration's list: who asks, or what was reported. */
const caseTitles: Record<SupportSubject, (name: string) => string> = {
  help: (name) => `${name} pita za pomoć`,
  verification: (name) => `${name} traži verifikaciju`,
  deletion: (name) => `${name} traži brisanje naloga`,
  // An appeal is named as one (the owner's decisions of 2026-12-01 and 2026-12-02).
  warning: () => supportScreenTitle("warning"),
  person: () => "Prijavljena osoba",
  business: () => "Prijavljena djelatnost",
  review: () => "Prijavljena recenzija",
  conversation: () => "Prijavljen razgovor",
  reel: () => "Prijavljen Reel",
  reel_comment: () => "Prijavljen komentar na Reel",
  job_ad: () => "Prijavljen oglas za posao",
  job_profile: () => "Prijavljen profil za posao",
  partner_rating: () => "Prijavljena ocjena partnera",
};
export const supportCaseTitle = (subject: SupportSubject, name: string): string =>
  caseTitles[subject](name);
