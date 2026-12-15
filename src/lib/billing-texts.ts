import { msg } from "./i18n/translate";
import { membershipPath, type PackageId } from "./packages";

/**
 * Texts that would become false once a membership can be paid on the web, each beside the text
 * that replaces it. The second of each pair is shown only while billing is offered; with billing
 * off, and always in the Play edition, the first stays word for word.
 */
export const payAtBusinessText = msg("Plaćaš kod djelatnosti. U aplikaciji nema plaćanja.");
export const payAtBusinessOfferedText = msg(
  "Plaćaš kod djelatnosti. Preko AhiBizza se ova usluga ne plaća.",
);

export const investmentNoticeOfferedText = msg(
  "Prijava nije ugovor ni obaveza ulaganja. Ovom prijavom se ne uplaćuje novac.",
);

export const noPurchasesText = msg("Aplikacija nema kupovina ni plaćanja.");
export const purchasesOfferedText = msg(
  "Članarine i Ahi kredite na webu naplaćuje Dodo Payments, koji je prodavač u toj kupovini i obrađuje podatke o kartici u svom okviru unutar naše stranice. AhiBizz ne vidi i ne čuva broj kartice; čuvamo iznos, datum i stanje uplate, vrstu kartice i njene zadnje četiri cifre. U Android aplikaciji nema kupovina ni plaćanja.",
);

/** The landing page's "Članarine" and its question about paying, while billing is offered. */
export const chargingOfferedText = msg("Članarinu plaćaš karticom na webu, mjesečno, u eurima.");
export const membershipsNoteOfferedText = msg(
  "Cijene su u konvertibilnim markama (KM), mjesečno. Naplaćuje se u eurima · 1 € = 1,95583 KM. Članarina ne daje oznaku provjere ni Halal oznaku.",
);
export const payingQuestion = "Gdje plaćam članarinu?";
export const payingAnswerOfferedText = msg(
  "Na webu, karticom, na stranici Moja članarina. Plaćanje obrađuje Dodo Payments, u eurima, jednom mjesečno. Basic je besplatan prvih 12 mjeseci i ne traži karticu. Članarina se odmah vidi i u aplikaciji na telefonu, na istom nalogu.",
);
export const chooseText = msg("Izaberi {name}");
/** Where choosing a membership leads: Basic to its free year, the others to the payment page. */
export function membershipChoicePath(id: PackageId): string {
  return id === "basic" ? `${membershipPath}/basic` : `${membershipPath}/placanje?paket=${id}`;
}
