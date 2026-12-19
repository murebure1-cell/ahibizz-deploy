import { businessInquiryPath, businessUuid, ownerCalendarPath } from "./business-today";
import { msg } from "./i18n/translate";
import { messageLink } from "./messaging";
import { marketingPath } from "./social-posts";

export const activityInboxPath = "/nalog/obavijesti";
export const deviceNotificationSettingsPath = "/nalog?odjeljak=postavke&prikaz=obavijesti";
export const friendsPath = "/nalog?odjeljak=prijatelji";
export type ActivityKind =
  | "message"
  | "service"
  | "rental"
  | "stay"
  | "reel"
  | "connection"
  | "social_post"
  | "offer"
  /** Something waits for the administration (0110). */
  | "admin"
  /** The owner's business was published or returned (0110). */
  | "business"
  /** Poslovi (0112): an application, the owner's answer or decline, an ad the administration hid. */
  | "job"
  /** Saradnje (0113): a proposal or its reminder, a confirmation, a partner rating that was hidden. */
  | "partnership"
  /** Bedževi djelatnosti (0114): a level the business newly reached. */
  | "badge";
export type ActivityAction =
  | "message"
  | "request"
  | "accept"
  | "confirm"
  | "approve"
  | "decline"
  | "cancel"
  | "complete"
  /** Termini (0117): the owner moved a confirmed appointment, or offered another time. */
  | "reschedule"
  | "propose"
  | "published"
  | "rejected"
  | "waiting"
  | "business"
  | "changes"
  | "reel"
  | "review"
  | "returned"
  | "applied"
  | "answered"
  | "declined"
  | "hidden"
  | "earned";
export type ActivityRow = {
  id: string;
  version: number;
  kind: ActivityKind;
  action: ActivityAction;
  subjectId: string;
  businessId: string | null;
  businessTitle: string | null;
  subjectName: string | null;
  personId: string | null;
  startsAt: string | null;
  timezone: string | null;
  ownerSide: boolean;
  happenedAt: string;
  unread: boolean;
};

const labels = {
  service: {
    request: msg("Novi zahtjev za termin"),
    approve: msg("Termin je potvrđen"),
    decline: msg("Termin je odbijen"),
    cancel: msg("Termin je otkazan"),
    complete: msg("Termin je završen"),
    reschedule: msg("Termin je pomjeren"),
    propose: msg("Predloženo ti je drugo vrijeme termina"),
  },
  rental: {
    request: msg("Novi zahtjev za najam"),
    approve: msg("Najam je potvrđen"),
    decline: msg("Zahtjev za najam je odbijen"),
    cancel: msg("Najam je otkazan"),
    complete: msg("Najam je završen"),
  },
  stay: {
    request: msg("Novi zahtjev za smještaj"),
    approve: msg("Smještaj je potvrđen"),
    decline: msg("Zahtjev za smještaj je odbijen"),
    cancel: msg("Smještaj je otkazan"),
    complete: msg("Boravak je završen"),
  },
} as const;

export function activityLabel({ kind, action }: Pick<ActivityRow, "kind" | "action">) {
  if (kind === "message") return msg("Nova poruka");
  if (kind === "connection")
    return action === "accept"
      ? msg("Zahtjev za prijateljstvo je prihvaćen")
      : msg("Novi zahtjev za prijateljstvo");
  if (kind === "social_post") return msg("Objava za mreže čeka tvoje odobrenje");
  if (kind === "offer") return msg("Nova akcija");
  if (kind === "admin") {
    if (action === "business") return msg("Nova djelatnost čeka pregled");
    if (action === "changes") return msg("Izmjene djelatnosti čekaju pregled");
    if (action === "reel") return msg("Reel čeka pregled");
    return msg("Nova recenzija");
  }
  if (kind === "business")
    return action === "published" ? msg("Djelatnost je objavljena") : msg("Djelatnost je vraćena");
  if (kind === "job") {
    if (action === "applied") return msg("Nova prijava na oglas za posao");
    if (action === "answered") return msg("Poslodavac ti je odgovorio na prijavu");
    if (action === "hidden") return msg("Oglas za posao je sakriven");
    return msg("Nisi izabran/a za ovaj posao");
  }
  if (kind === "partnership") {
    if (action === "request") return msg("Potvrdi saradnju");
    if (action === "hidden") return msg("Tvoja ocjena partnera je sakrivena");
    return msg("Saradnja je potvrđena");
  }
  if (kind === "badge") return msg("Novi bedž djelatnosti");
  if (kind === "reel")
    return action === "published" ? msg("Reel je objavljen") : msg("Reel je vraćen");
  return labels[kind][action as keyof (typeof labels)[typeof kind]] ?? msg("Promjena termina");
}

function calendarDay(startsAt: string | null, timezone: string | null) {
  if (!startsAt || !timezone) return undefined;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(startsAt));
    const value = (type: string) => parts.find((part) => part.type === type)?.value;
    return `${value("year")}-${value("month")}-${value("day")}`;
  } catch {
    return undefined;
  }
}

/** Where the administration decides each waiting thing; the e-mail links to the same place. */
export function adminActivityPath(action: ActivityAction | string): string {
  if (action === "reel") return "/administracija/reels";
  if (action === "review") return "/administracija?odjeljak=recenzije";
  return "/administracija?odjeljak=pregled";
}

export function activityTarget(row: ActivityRow) {
  if (row.kind === "connection") return friendsPath;
  if (row.kind === "social_post") return marketingPath;
  if (row.kind === "offer")
    return businessUuid(row.businessId) ? `/djelatnosti/${row.businessId}` : "/akcije";
  if (row.kind === "admin") return adminActivityPath(row.action);
  if (row.kind === "business") return "/nalog?odjeljak=djelatnosti";
  // Poslovi, Saradnje and the badges of a business are the app's own screens; on the web the row
  // stays in the list.
  if (row.kind === "job" || row.kind === "partnership" || row.kind === "badge")
    return activityInboxPath;
  if (!businessUuid(row.subjectId)) return activityInboxPath;
  if (row.kind === "message") {
    if (row.personId && /^[A-Za-z0-9_-]{1,128}$/.test(row.personId))
      return messageLink({ kind: "person", targetId: row.personId });
    return businessInquiryPath(row.subjectId);
  }
  if (!businessUuid(row.businessId)) return activityInboxPath;
  if (row.kind === "reel") {
    return row.action === "published"
      ? `/reels/${row.subjectId}`
      : `/nalog/reels?djelatnost=${row.businessId}#reel-${row.subjectId}`;
  }
  if (row.ownerSide) {
    return ownerCalendarPath({
      businessId: row.businessId,
      kind: row.kind,
      ...(row.kind === "service" ? { day: calendarDay(row.startsAt, row.timezone) } : {}),
    });
  }
  const history = ["decline", "cancel", "complete"].includes(row.action);
  return `/nalog?odjeljak=termini${history ? "&prikaz=historija" : ""}`;
}
