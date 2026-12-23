import { accountDate, bosnianDateTime } from "../../lib/display-date";
import { supportEmail } from "../../lib/support-requests";
import { renderAhiEmail } from "./layout";

/**
 * Notices to a member about her own account and businesses (migration 0077, the Mail boards of
 * 2026-11-27). Bosnian only, like every message the app sends (docs/I18N.md). `mailId` is the
 * account_notice_mail row: the same on every attempt to send it. Nothing here carries the text
 * of a message, an IP address or a place.
 */
type Common = Readonly<{ to: string; url: string; mailId: string }>;
export type BusinessSubmittedEmail = Common &
  Readonly<{ kind: "business-submitted"; business: string; at: string }>;
export type BusinessPublishedEmail = Common &
  Readonly<{ kind: "business-published"; business: string; at: string }>;
export type BusinessReturnedEmail = Common &
  Readonly<{ kind: "business-returned"; business: string; reason: string | null }>;
export type BusinessChangesRejectedEmail = Common &
  Readonly<{ kind: "business-changes-rejected"; business: string; reason: string }>;
/** The administration hid, restored or deleted the business (0137). */
export type BusinessByAdministrationEmail = Common &
  Readonly<{
    kind: "business-by-administration";
    business: string;
    what: "archive" | "recover" | "remove";
    at: string;
  }>;
export type VerificationResultEmail = Common &
  Readonly<{
    kind: "verification-result";
    subject: "person" | "business";
    /** The person's name or the business title. */
    label: string;
    verified: boolean;
    reason: string | null;
    at: string;
  }>;
export type AccountRejectedEmail = Common & Readonly<{ kind: "account-rejected" }>;
export type SupportReceivedEmail = Common &
  Readonly<{
    kind: "support-received";
    topic: string;
    /** The person's own question, only for a help request; never a report's details. */
    question: string | null;
  }>;
/** The administration's answer to a question sent through Pomoć (0134). */
export type SupportAnsweredEmail = Common &
  Readonly<{ kind: "support-answered"; question: string; answer: string }>;
export type ProfileDeletedEmail = Common & Readonly<{ kind: "profile-deleted"; at: string }>;
export type PasswordChangedEmail = Common &
  Readonly<{ kind: "password-changed"; at: string; device: string | null }>;
export type NewSignInEmail = Common &
  Readonly<{ kind: "new-sign-in"; at: string; device: string | null }>;
export type NewMessageEmail = Common &
  Readonly<{
    kind: "new-message";
    /** The conversation's name as the recipient sees it in the app. */
    from: string;
    at: string;
  }>;
export type NewReviewEmail = Common &
  Readonly<{
    kind: "new-review";
    business: string;
    author: string;
    rating: number;
    text: string;
  }>;
/** Something waits for the administration (0110). */
export type AdminWaitingEmail = Common &
  Readonly<{
    kind: "admin-waiting";
    what: "business" | "changes" | "reel" | "review" | "problem" | "payment";
    /** Nothing when it is about the server or a payment (0132). */
    business: string | null;
    /** The Reel's title, the review's text, what does not work or why the payment was held. */
    subject: string | null;
  }>;
/** A Reel the person sent was published or returned (0110). */
export type ReelDecidedEmail = Common &
  Readonly<{ kind: "reel-decided"; published: boolean; title: string; business: string }>;
export type NoticeEmail =
  | AdminWaitingEmail
  | ReelDecidedEmail
  | BusinessSubmittedEmail
  | BusinessPublishedEmail
  | BusinessReturnedEmail
  | BusinessChangesRejectedEmail
  | BusinessByAdministrationEmail
  | VerificationResultEmail
  | AccountRejectedEmail
  | SupportReceivedEmail
  | SupportAnsweredEmail
  | ProfileDeletedEmail
  | PasswordChangedEmail
  | NewSignInEmail
  | NewMessageEmail
  | NewReviewEmail;
export type NoticeEmailKind = NoticeEmail["kind"];
export type NoticeEmailSender = (message: NoticeEmail) => Promise<void>;
export const noticeEmailKinds = [
  "business-submitted",
  "business-published",
  "business-returned",
  "business-changes-rejected",
  "business-by-administration",
  "verification-result",
  "account-rejected",
  "support-received",
  "support-answered",
  "profile-deleted",
  "password-changed",
  "new-sign-in",
  "new-message",
  "new-review",
  "admin-waiting",
  "reel-decided",
] as const satisfies readonly NoticeEmailKind[];

const administrationWords = {
  archive: {
    verb: "sakrivena",
    intro: "sakrila „{business}“. Djelatnost se više ne vidi u pretrazi, a podaci su sačuvani.",
  },
  recover: {
    verb: "vraćena",
    intro: "vratila „{business}“. U Mojim djelatnostima vidiš njeno sadašnje stanje.",
  },
  remove: {
    verb: "izbrisana",
    intro: "izbrisala „{business}“. Ovo brisanje je trajno.",
  },
} as const;
const waitingTitles: Record<AdminWaitingEmail["what"], string> = {
  business: "Nova djelatnost čeka pregled",
  changes: "Izmjene djelatnosti čekaju pregled",
  reel: "Reel čeka pregled",
  review: "Nova recenzija",
  problem: "Nešto na AhiBizzu ne radi",
  payment: "Uplata čeka provjeru",
};
const waitingSubjects: Partial<Record<AdminWaitingEmail["what"], string>> = {
  problem: "Šta ne radi",
  payment: "Razlog",
};
function waitingIntro({ what, business, subject }: AdminWaitingEmail): string {
  if (what === "review")
    return `„${business}“ ima novu recenziju. Pogledaj je i po potrebi sakrij.`;
  if (what === "payment")
    return "Dodo je javio uplatu koju sistem nije mogao sam obraditi, pa član možda nema ono što je platio.";
  if (what === "problem")
    return subject
      ? "Server je sam primijetio kvar. U Stanju sistema piše otkad traje i šta ga je izazvalo."
      : "Server je sam primijetio kvar, a u međuvremenu opet radi. U Stanju sistema piše šta se desilo.";
  return `„${business}“ čeka odluku administracije.`;
}

const choiceNote = "Ove mailove možeš isključiti u Postavkama, pod Obavijesti.";
const notMe = `Ako promjena nije tvoja, odmah postavi novu lozinku i piši na ${supportEmail}.`;

/** At most `limit` characters, cut at a word where one is near. */
export function shortText(text: string, limit = 280): string {
  const plain = text.replace(/\s+/gu, " ").trim();
  if (plain.length <= limit) return plain;
  const cut = plain.slice(0, limit);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function noticeMailContent(message: NoticeEmail) {
  switch (message.kind) {
    case "admin-waiting":
      return renderAhiEmail({
        subject: `${waitingTitles[message.what]}${message.business ? `: ${message.business}` : ""} — AhiBizz`,
        title: waitingTitles[message.what],
        intro: waitingIntro(message),
        details: [
          ...(message.business ? [{ label: "Djelatnost", value: message.business }] : []),
          ...(message.subject
            ? [
                {
                  label: waitingSubjects[message.what] ?? "Sadržaj",
                  value: shortText(message.subject),
                },
              ]
            : []),
        ],
        actionLabel: "Otvori administraciju",
        url: message.url,
      });
    case "reel-decided":
      return renderAhiEmail({
        subject: `${message.published ? "Reel je objavljen" : "Reel je vraćen"} — AhiBizz`,
        title: message.published ? "Reel je objavljen" : "Reel je vraćen",
        intro: message.published
          ? `„${message.title}“ je sada vidljiv na AhiBizzu.`
          : `„${message.title}“ nije objavljen. Pogledaj ga u svojim reelovima.`,
        details: [
          { label: "Reel", value: message.title },
          { label: "Djelatnost", value: message.business },
        ],
        actionLabel: "Moji reelovi",
        url: message.url,
      });
    case "business-submitted":
      return renderAhiEmail({
        subject: `${message.business} je poslana na pregled — AhiBizz`,
        title: "Djelatnost je poslana na pregled",
        intro: `„${message.business}“ čeka kratki pregled administracije. Javimo ti čim bude odluka.`,
        details: [
          { label: "Djelatnost", value: message.business },
          { label: "Poslano", value: accountDate(message.at) },
        ],
        actionLabel: "Moje djelatnosti",
        url: message.url,
      });
    case "business-published":
      return renderAhiEmail({
        subject: `${message.business} je objavljena — AhiBizz`,
        title: "Djelatnost je objavljena",
        intro: `„${message.business}“ se sada vidi u pretrazi i na mapi. Podijeli link s mušterijama.`,
        details: [
          { label: "Djelatnost", value: message.business },
          { label: "Objavljeno", value: accountDate(message.at) },
        ],
        actionLabel: "Otvori djelatnost",
        url: message.url,
      });
    case "business-returned":
      return renderAhiEmail({
        subject: `${message.business} je vraćena na doradu — AhiBizz`,
        title: "Djelatnost je vraćena na doradu",
        intro: `Pregledali smo „${message.business}“. Prije objave treba nešto dopuniti.`,
        details: message.reason ? [{ label: "Poruka administracije", value: message.reason }] : [],
        actionLabel: "Dopuni djelatnost",
        url: message.url,
      });
    case "business-changes-rejected":
      return renderAhiEmail({
        subject: `Izmjene za ${message.business} nisu prihvaćene — AhiBizz`,
        title: "Izmjene nisu prihvaćene",
        intro: `Pregledali smo izmjene za „${message.business}“ i ovaj put ih nismo prihvatili. Djelatnost ostaje objavljena kakva je bila.`,
        details: [
          { label: "Djelatnost", value: message.business },
          { label: "Razlog", value: message.reason },
        ],
        paragraphs: ["Izmjene možeš ispraviti i ponovo poslati na pregled."],
        actionLabel: "Moje djelatnosti",
        url: message.url,
      });
    case "business-by-administration": {
      const { verb, intro } = administrationWords[message.what];
      return renderAhiEmail({
        subject: `${message.business} je ${verb} — AhiBizz`,
        title: `Djelatnost je ${verb}`,
        intro: `Administracija je ${intro.replace("{business}", message.business)}`,
        details: [
          { label: "Djelatnost", value: message.business },
          { label: "Datum", value: accountDate(message.at) },
        ],
        paragraphs: [`Ako misliš da je greška, piši nam na ${supportEmail}.`],
        actionLabel: "Moje djelatnosti",
        url: message.url,
      });
    }
    case "verification-result": {
      const person = message.subject === "person";
      if (message.verified)
        return renderAhiEmail({
          subject: `${person ? "Profil je verifikovan" : `${message.label} je verifikovana`} — AhiBizz`,
          title: person ? "Profil je verifikovan" : "Djelatnost je verifikovana",
          intro: person
            ? "Provjerili smo ko vodi profil. Oznaka provjere je sada vidljiva uz tvoje ime."
            : `Provjerili smo djelatnost „${message.label}“. Oznaka provjere je sada vidljiva na njenom profilu.`,
          details: [
            { label: person ? "Profil" : "Djelatnost", value: message.label },
            { label: "Verifikovano", value: accountDate(message.at) },
          ],
          actionLabel: person ? "Pogledaj profil" : "Moje djelatnosti",
          url: message.url,
          note: "Oznaka provjere se ne kupuje i ne zavisi od članarine. Ako se podaci promijene, možemo tražiti novu provjeru.",
        });
      return renderAhiEmail({
        subject: "Oznaka provjere je povučena — AhiBizz",
        title: "Oznaka provjere je povučena",
        intro: person
          ? "Administracija je povukla oznaku provjere s tvog profila."
          : `Administracija je povukla oznaku provjere s djelatnosti „${message.label}“.`,
        details: message.reason ? [{ label: "Razlog", value: message.reason }] : [],
        actionLabel: "Zatraži ponovo",
        url: message.url,
        note: `Pitanja: ${supportEmail}`,
      });
    }
    case "account-rejected":
      return renderAhiEmail({
        subject: "Nalog nije odobren — AhiBizz",
        title: "Nalog nije odobren",
        intro: "Pregledali smo registraciju i ovaj put je nismo mogli odobriti.",
        paragraphs: ["Prijava na ovaj nalog nije moguća."],
        url: message.url,
        note: `Misliš da je greška? Odgovori na ovu poruku ili piši na ${supportEmail}.`,
      });
    case "support-received":
      return renderAhiEmail({
        subject: "Primili smo tvoj zahtjev — AhiBizz",
        title: "Primili smo tvoj zahtjev",
        intro: "Hvala. Odgovor stiže na ovaj email.",
        details: [
          { label: "Tema", value: message.topic },
          ...(message.question ? [{ label: "Tvoje pitanje", value: message.question }] : []),
        ],
        actionLabel: "Česta pitanja",
        url: message.url,
      });
    case "support-answered": {
      const [first = "", ...rest] = message.answer.split(/\n+/);
      return renderAhiEmail({
        subject: "Odgovor na tvoje pitanje — AhiBizz",
        title: "Odgovor na tvoje pitanje",
        intro: first,
        paragraphs: rest,
        details: [{ label: "Tvoje pitanje", value: message.question }],
        actionLabel: "Moja pitanja",
        url: message.url,
        note: `Treba ti još nešto? Piši na ${supportEmail}.`,
      });
    }
    case "profile-deleted":
      // No button into the app: the account is gone. The site's address stays in the footer.
      return renderAhiEmail({
        subject: "Nalog je obrisan — AhiBizz",
        title: "Nalog je obrisan",
        intro:
          "Tvoj AhiBizz nalog i njegov sadržaj su obrisani na tvoj zahtjev. Hvala na povjerenju.",
        details: [{ label: "Obrisano", value: accountDate(message.at) }],
        url: message.url,
        note: `Ako brisanje nije tvoj zahtjev, odmah piši na ${supportEmail}.`,
      });
    case "password-changed":
      return renderAhiEmail({
        subject: "Lozinka je promijenjena — AhiBizz",
        title: "Lozinka je promijenjena",
        intro: "Lozinka za tvoj AhiBizz nalog je upravo promijenjena.",
        details: [
          { label: "Kada", value: bosnianDateTime(message.at) },
          ...(message.device ? [{ label: "Uređaj", value: message.device }] : []),
        ],
        paragraphs: ["Ako je promjena tvoja, ne trebaš ništa raditi."],
        actionLabel: "Nisam ja",
        url: message.url,
        note: notMe,
      });
    case "new-sign-in":
      return renderAhiEmail({
        subject: "Prijava s novog uređaja — AhiBizz",
        title: "Prijava s novog uređaja",
        intro: "Neko se prijavio na tvoj nalog s uređaja koji ranije nismo vidjeli.",
        details: [
          { label: "Kada", value: bosnianDateTime(message.at) },
          ...(message.device ? [{ label: "Uređaj", value: message.device }] : []),
        ],
        actionLabel: "Pogledaj aktivne prijave",
        url: message.url,
        note: "Ne prepoznaješ prijavu? Odjavi taj uređaj i promijeni lozinku.",
      });
    case "new-message":
      // The text stays in the app: a mail box is read on more devices than the app.
      return renderAhiEmail({
        subject: `Nova poruka od ${message.from} — AhiBizz`,
        title: "Nova poruka",
        intro: `Imaš novu poruku: ${message.from}.`,
        details: [{ label: "Stigla", value: bosnianDateTime(message.at) }],
        actionLabel: "Odgovori",
        url: message.url,
        note: `Ovaj mail stiže samo kad poruku ne pročitaš u aplikaciji. ${choiceNote}`,
      });
    case "new-review":
      return renderAhiEmail({
        subject: `Nova recenzija za ${message.business} — AhiBizz`,
        title: `Nova recenzija za ${message.business}`,
        intro: "Stigla je nova ocjena tvoje djelatnosti.",
        details: [
          // A short name already ends with a full stop ("Lejla H."), so it stands as a detail.
          { label: "Autor", value: message.author },
          { label: "Ocjena", value: `${message.rating} od 5` },
          { label: "Recenzija", value: shortText(message.text) },
        ],
        actionLabel: "Odgovori na recenziju",
        url: message.url,
        note: choiceNote,
      });
  }
}
