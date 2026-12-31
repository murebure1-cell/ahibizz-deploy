import { analyticsPath } from "./account-analytics";
import { businessInquiryPath, businessUuid, ownerCalendarPath } from "./business-today";
import { accountDate, appointmentMoment, clockTime } from "./display-date";
import { homePath } from "./front-page";
import type { Locale } from "./i18n/locales";
import { msg, type Translate } from "./i18n/translate";
import { messageLink, voiceMessageBody } from "./messaging";
import { marketingPath } from "./social-posts";
import { serviceQuestion, suggestionText } from "./suggestions";

export const activityInboxPath = "/nalog/obavijesti";
export const deviceNotificationSettingsPath = "/nalog?odjeljak=postavke&prikaz=obavijesti";
export const friendsPath = "/nalog?odjeljak=prijatelji";
/** What the person asked through Pomoć and what the administration answered (0134). */
export const ownQuestionsPath = "/nalog/pitanja";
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
  | "badge"
  /** Recenzije: the owner's first answer to the member's review (0119), a new review to the owner (0130). */
  | "review"
  /** Pomoć: the administration answered the person's question (0134). */
  | "support"
  /** Prijedlozi (0139): new businesses, a service nearby, a saved business's reel, the owner's week. */
  | "suggestion";
/** The filters of the notification list (`?group=`), each a set of kinds. */
export const activityGroups = {
  bookings: ["service", "rental", "stay"],
  offers: ["offer"],
  messages: ["message"],
} as const satisfies Record<string, readonly ActivityKind[]>;
export type ActivityGroup = keyof typeof activityGroups;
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
  /** Termini (0119): the evening before a confirmed appointment; and the answer to a review. */
  | "reminder"
  | "reply"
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
  | "earned"
  /** For the administration (0132): something stopped working, a payment was held. */
  | "problem"
  | "payment"
  /** Prijedlozi (0139). */
  | "new"
  | "service"
  | "saved"
  | "week";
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
  /** On a message: the other person's name in a personal conversation, and how it begins. */
  personName?: string | null;
  preview?: string | null;
  /** On an offer: its last day. */
  endsOn?: string | null;
  /** On a suggestion: the town, the main category, how many businesses or views, and calls. */
  city?: string | null;
  categoryId?: string | null;
  categoryName?: string | null;
  amount?: number | null;
  calls?: number | null;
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
    reminder: msg("Podsjetnik"),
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

export function activityLabel({
  kind,
  action,
  categoryName,
}: Pick<ActivityRow, "kind" | "action" | "categoryName">) {
  if (kind === "suggestion") {
    if (action === "new") return msg("Novi na AhiBizzu");
    if (action === "service") return serviceQuestion(categoryName);
    return action === "week" ? msg("Tvoja sedmica") : msg("Novi reel");
  }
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
    if (action === "problem") return msg("Nešto na AhiBizzu ne radi");
    if (action === "payment") return msg("Uplata čeka provjeru");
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
  if (kind === "support") return msg("Stigao je odgovor podrške");
  if (kind === "review")
    return action === "review" ? msg("Nova recenzija") : msg("Odgovor na recenziju");
  if (kind === "reel")
    return action === "published" ? msg("Reel je objavljen") : msg("Reel je vraćen");
  return labels[kind][action as keyof (typeof labels)[typeof kind]] ?? msg("Promjena termina");
}

/**
 * The whole sentence the notification list draws under the title, in the reader's language:
 * "Studio Sestre: ponedjeljak 21. 12. u 14:30." Built only from what the row carries; a row
 * that carries nothing more says its title as a sentence.
 */
export function activityText(row: ActivityRow, t: Translate, locale: Locale = "bs"): string {
  const business = row.businessTitle,
    subject = row.subjectName;
  const pair = (head: string | null | undefined, tail: string | null | undefined) =>
    head && tail ? `${head}: ${tail}${/[.!?…]$/.test(tail) ? "" : "."}` : null;
  const titled = `${t(activityLabel(row))}.`;
  if (row.kind === "message")
    return (
      pair(
        row.personName ?? business,
        row.preview === ""
          ? t("Slika")
          : row.preview === voiceMessageBody
            ? t("Glasovna poruka")
            : row.preview,
      ) ?? t("Stigla ti je nova poruka.")
    );
  if (row.kind === "connection")
    return row.action === "accept"
      ? t("Tvoj zahtjev za prijateljstvo je prihvaćen.")
      : t("Neko želi da te doda u prijatelje.");
  if (row.kind === "social_post") return t("Pregledaj objavu, pa je odobri ili vrati.");
  // Never its words: this sentence also goes through Google and shows on a locked screen.
  if (row.kind === "support") return t("Otvori svoje pitanje i pročitaj odgovor.");
  if (row.action === "problem") return t("Otvori Stanje sistema i vidi šta ne radi i otkad.");
  if (row.action === "payment")
    return t("Otvori Kredite i uplate i provjeri je: član možda nema ono što je platio.");
  if (row.kind === "suggestion") return suggestionText(row, t) ?? titled;
  if (!business) return titled;
  if (row.kind === "offer" && subject && row.endsOn)
    return t("{business}: {offer}. Do {date}", {
      business,
      offer: subject,
      date: accountDate(row.endsOn),
    });
  if (row.kind === "business")
    return row.action === "published"
      ? t("{business} je sada vidljiva svima.", { business })
      : t("{business} je vraćena na doradu.", { business });
  if (row.kind === "badge") return t("{business} je osvojila novi bedž.", { business });
  if (row.kind === "review" && row.action === "review")
    return subject
      ? t("{business} je dobila ocjenu {rating} od 5.", { business, rating: subject })
      : t("{business} je dobila novu recenziju.", { business });
  if (row.kind === "review") return t("{business} ti je odgovorio na recenziju.", { business });
  if (row.kind === "partnership" && row.action === "request" && subject)
    return t("{partner} navodi tvoju djelatnost {business} kao partnera.", {
      partner: subject,
      business,
    });
  if (row.kind === "service" && row.startsAt && row.timezone) {
    if (row.action === "reminder")
      return t("Sutra u {time} imaš termin: {business}.", {
        time: clockTime(row.startsAt, row.timezone),
        business,
      });
    // The owner knows her business; she is told which service.
    return `${(row.ownerSide && subject) || business}: ${appointmentMoment(row.startsAt, locale, row.timezone)}.`;
  }
  return pair(business, subject) ?? `${business}: ${titled}`;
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
  if (action === "problem") return "/administracija/stanje";
  if (action === "payment") return "/administracija?odjeljak=uplate";
  return "/administracija?odjeljak=pregled";
}

export function activityTarget(row: ActivityRow) {
  if (row.kind === "connection") return friendsPath;
  if (row.kind === "social_post") return marketingPath;
  if (row.kind === "offer")
    return businessUuid(row.businessId) ? `/djelatnosti/${row.businessId}` : "/akcije";
  if (row.kind === "admin") return adminActivityPath(row.action);
  if (row.kind === "suggestion") {
    if (row.action === "service" && row.categoryId)
      return `/pretraga?${new URLSearchParams({ categoryId: row.categoryId })}`;
    if (row.action === "week") return analyticsPath(null, 7);
    // "Novi": the home begins with the newest.
    return row.businessId ? `/djelatnosti/${row.businessId}` : homePath;
  }
  if (row.kind === "business") return "/nalog?odjeljak=djelatnosti";
  if (row.kind === "review")
    return businessUuid(row.businessId) ? `/djelatnosti/${row.businessId}` : activityInboxPath;
  // Poslovi, Saradnje and the badges of a business are the app's own screens; on the web the row
  // stays in the list.
  if (row.kind === "job" || row.kind === "partnership" || row.kind === "badge")
    return activityInboxPath;
  if (!businessUuid(row.subjectId)) return activityInboxPath;
  if (row.kind === "support") return `${ownQuestionsPath}#${row.subjectId}`;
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
