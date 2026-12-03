import { accountDate } from "../../lib/display-date";
import { warningLimit } from "../../lib/moderation";
import type { ModerationEmail } from "../auth/mail";
import { renderAhiEmail } from "./layout";

/**
 * The texts of the moderation e-mails (spec docs/OPOMENE-I-RECENZIJE.md section 6). Like every
 * message the app sends they are Bosnian only and stay outside the catalog (docs/I18N.md). An
 * inspection task names the business, its city and the rule, never the report or who sent it;
 * the administration's brief stays in the app.
 */
// An appeal is its own step in the app (decision 7 of 2026-12-02), not a reply or a support message.
const wrongNote =
  "Ako misliš da opomena nije tačna, uloži žalbu: u Mojim djelatnostima pritisni „Uloži žalbu“ kod opomene.";
const unaffected =
  "Treća opomena suspenduje ovu djelatnost. Nalog i ostale djelatnosti nisu pogođeni.";

/** "D. M. YYYY." for a calendar day, without the reader's time zone moving it. */
export function moderationDay(day: string): string {
  return accountDate(`${day}T12:00:00Z`, "UTC");
}

export function moderationMailContent(message: ModerationEmail) {
  switch (message.kind) {
    case "warning":
      return renderAhiEmail({
        subject: `Opomena za ${message.business} — AhiBizz`,
        title: `Opomena ${message.sequence} od ${warningLimit}`,
        intro: `Djelatnost „${message.business}“ je dobila opomenu.`,
        details: [
          { label: "Pravilo", value: message.rule },
          { label: "Utvrđeno", value: message.finding },
        ],
        paragraphs: [
          ...(message.checkedOn
            ? [`Utvrđeno nenajavljenom provjerom ${moderationDay(message.checkedOn)}`]
            : []),
          unaffected,
        ],
        actionLabel: "Moje djelatnosti",
        url: message.url,
        note: wrongNote,
      });
    case "business-suspension":
      return renderAhiEmail({
        subject: `Djelatnost ${message.business} je suspendovana — AhiBizz`,
        title: "Djelatnost je suspendovana",
        intro: `Treća opomena: ${message.rule}. ${message.finding}`,
        paragraphs: [
          "Djelatnost se ne vidi u pretrazi, na mapi ni na svojoj stranici. Nalog i ostale djelatnosti ostaju.",
        ],
        actionLabel: "Moje djelatnosti",
        url: message.url,
        note: wrongNote,
      });
    case "account-suspension":
      return renderAhiEmail({
        subject: "Nalog je suspendovan — AhiBizz",
        title: "Nalog je suspendovan",
        intro: `Razlog: ${message.reason}`,
        paragraphs: ["Prijava i tvoje djelatnosti nisu dostupni dok je nalog suspendovan."],
        url: message.url,
        note: "Odgovor na ovaj email stiže podršci.",
      });
    case "inspection-task":
      return renderAhiEmail({
        subject: "Novi zadatak inspekcije — AhiBizz",
        title: "Nenajavljena provjera",
        intro: "Administracija ti je poslala novi zadatak.",
        details: [
          { label: "Djelatnost", value: message.business },
          ...(message.city ? [{ label: "Grad", value: message.city }] : []),
          { label: "Pravilo", value: message.rule },
        ],
        paragraphs: ["Ne najavljuj posjetu."],
        actionLabel: "Otvori zadatak",
        url: message.url,
      });
    case "review-confirmation":
      return renderAhiEmail({
        subject: "Potvrdi recenziju — AhiBizz",
        title: "Potvrdi recenziju",
        intro: `Tvoja recenzija za ${message.business} se objavljuje kad je potvrdiš.`,
        actionLabel: "Objavi recenziju",
        url: message.url,
        note: "Link vrijedi 72 sata. Ako recenziju nisi pisao ti, zanemari ovu poruku.",
      });
    case "review-removed":
      return renderAhiEmail({
        subject: "Recenzija je uklonjena — AhiBizz",
        title: "Recenzija je uklonjena",
        intro: `Tvoja recenzija za ${message.business} je uklonjena. Razlog: ${message.reason}`,
        url: message.url,
        note: "Ako misliš da odluka nije tačna, odgovori na ovaj email.",
      });
  }
}
