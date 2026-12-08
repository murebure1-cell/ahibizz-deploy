import { bosnianForm, msg } from "../../lib/i18n/translate";
import { translate } from "../../lib/i18n/translate-catalog";
import { openingLinkSeconds } from "../../lib/opening-mail";
import type { ApprovalReviewEmail, OpeningEmail } from "../auth/mail";
import { renderAhiEmail } from "./layout";

/**
 * The texts of "AhiBizz je otvoren" and of the note to the administration (migration 0069).
 * Like every message the app sends, they go out in Bosnian; the texts are marked for the
 * catalog (lib/i18n/messages/opening.ts) so a translation stands ready when messages follow the
 * person's language.
 */
const bs = (text: string, vars?: Record<string, string | number>) => translate("bs", text, vars);

/** The businesses of a pre-registration as they stand in the sentence: one, or all by name. */
export function preparedBusinesses(titles: readonly string[]): string {
  const named = titles.map((title) => `„${title}“`);
  if (named.length === 0) return "Pripremili smo ti nalog na ovu email adresu.";
  if (named.length === 1)
    return `Pripremili smo ti nalog na ovu email adresu i djelatnost ${named[0]}.`;
  return `Pripremili smo ti nalog na ovu email adresu i djelatnosti ${named.slice(0, -1).join(", ")} i ${named.at(-1)}.`;
}

/** "Link vrijedi 1 sat." with the lifetime the sign-in library gives its links. */
export function linkLifetime(seconds: number = openingLinkSeconds): string {
  const count = Math.max(1, Math.round(seconds / 3600));
  return bs(
    bosnianForm(
      count,
      msg("Link vrijedi {count} sat."),
      msg("Link vrijedi {count} sata."),
      msg("Link vrijedi {count} sati."),
    ),
    { count },
  );
}

const completeSentence = msg(
  "Tvoj lični profil i djelatnost su javni. Kad uđeš, dodaj svoju fotografiju i dopuni što nedostaje; aplikacija ti pokaže šta.",
);

const pendingSentence = msg(
  "Administracija ručno odobrava nove naloge. Kad tvoj bude odobren, dobit ćeš email.",
);

/**
 * "AhiBizz je otvoren" in its three forms (lib/opening-mail.ts). It promises no date, price,
 * package, verification or investment. The form "confirm" goes to an address nobody has
 * confirmed, so it says no more than the confirmation after a registration: no name, no
 * business and nothing of the approval. An account still awaiting approval is not offered a
 * sign-in it would be refused: "sign-in" then has no button, and "set-password" says the
 * password works once the account is approved.
 */
export function openingContent(message: OpeningEmail) {
  const paragraphs: string[] = [];
  if (message.variant !== "confirm" && message.businesses.length > 0)
    // A pre-registered person: the profile and the business are public (migration 0080), and
    // the app lists what the business still lacks.
    paragraphs.push(preparedBusinesses(message.businesses), bs(completeSentence));
  let actionLabel: string | undefined;
  let note: string | undefined;
  if (message.variant === "set-password") {
    paragraphs.push(
      message.pending
        ? bs(msg("Postavi lozinku sada; prijava radi kad nalog bude odobren."))
        : bs(msg("Za ulazak prvo postavi lozinku.")),
    );
    if (message.confirmsAddress)
      paragraphs.push(bs(msg("Postavljanjem lozinke potvrđuješ i email adresu.")));
    actionLabel = bs(msg("Postavi lozinku"));
    note = `${linkLifetime()} ${bs(msg("Ako istekne, koristi Zaboravljena lozinka na stranici za prijavu."))}`;
  } else if (message.variant === "confirm") {
    paragraphs.push(bs(msg("Za ulazak prvo potvrdi email adresu.")));
    actionLabel = bs(msg("Potvrdi email"));
    note = [
      linkLifetime(),
      bs(msg("Ako istekne, na stranici za prijavu odaberi Pošalji novu potvrdu emaila.")),
      bs(msg("Ako nalog nije tvoj, zanemari ovu poruku.")),
    ].join(" ");
  } else if (message.pending) {
    // The app turns away every sign-in of an account not yet approved, so this form has no
    // button: it says when signing in will work.
    paragraphs.push(bs(pendingSentence), bs(msg("Tada se možeš prijaviti svojim podacima.")));
  } else {
    paragraphs.push(bs(msg("Možeš se prijaviti svojim podacima.")));
    actionLabel = bs(msg("Prijavi se"));
  }
  // The address of "confirm" is unproven: like the confirmation after a registration, it says
  // nothing of the account's approval either way.
  if (message.pending && message.variant === "set-password") paragraphs.push(bs(pendingSentence));
  return renderAhiEmail({
    subject: bs(msg("AhiBizz je otvoren — AhiBizz")),
    title: bs(msg("AhiBizz je otvoren")),
    intro: bs(msg("Aplikacija AhiBizz je sada otvorena.")),
    paragraphs,
    actionLabel,
    url: message.url,
    note,
  });
}

/**
 * A name as it stands in the list: one line, no control characters, never empty. Registration
 * takes the name as typed, so any word in it that looks like an address or a link (it holds
 * "@", "://" or "www.") is left out: the message carries no address of the people in it and
 * no link a mail client could make of a name.
 */
export function listedName(name: string): string {
  const clean = name
    .replace(/\p{Cc}+/gu, " ")
    .split(/\s+/)
    .map((word) => (/@|:\/\/|www\./i.test(word) ? "…" : word))
    .join(" ")
    .trim();
  return clean || "—";
}

/**
 * To the administration: the accounts named here for the first time, by name only, and how many
 * wait in all. No address, no other detail of the people.
 */
export function approvalReviewContent(message: ApprovalReviewEmail) {
  return renderAhiEmail({
    subject: bs(msg("Nalozi čekaju odobrenje — AhiBizz")),
    title: bs(msg("Nalozi čekaju odobrenje")),
    intro: bs(msg("Ovi nalozi su potvrdili email i čekaju odluku:")),
    paragraphs: [
      message.names.map(listedName).join(" · "),
      bs(msg("Ukupno čeka odobrenje: {count}."), { count: message.total }),
    ],
    actionLabel: bs(msg("Pregledaj naloge")),
    url: message.url,
    note: bs(
      msg("Šaljemo najviše jedan ovakav email u 10 minuta. Novi nalozi dolaze u sljedećem."),
    ),
  });
}
