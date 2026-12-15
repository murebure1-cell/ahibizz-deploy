import { packagePrice } from "../../lib/billing-theme";
import { renderAhiEmail } from "./layout";

/**
 * The three reminders about the end of Basic's free first year (migration 0079, table
 * billing_notice_mail): 30 days before, 7 days before, and when it has ended. Written in Bosnian
 * only, like every message the app sends. They ask for nothing but say what happens: nothing is
 * deleted, and a package never grants a verification or Halal badge.
 */
export const billingEmailKinds = [
  "membership-free-30",
  "membership-free-7",
  "membership-free-ended",
] as const;
export type BillingEmail = Readonly<{
  kind: (typeof billingEmailKinds)[number];
  to: string;
  mailId: string;
  /** "Moj paket", where Basic is paid. */
  url: string;
  /** The last free day, already written for the reader. */
  until: string;
}>;

const price = `Nakon toga Basic košta ${packagePrice("basic")} mjesečno. Naplaćuje se u eurima, karticom, na webu.`;
const kept =
  "Ako tada ne platiš, ništa se ne briše; samo ne možeš dodati novu djelatnost, sobu ni vozilo dok ne platiš.";

/** The sentences of each reminder, in order. */
export function billingMailCopy(kind: BillingEmail["kind"], until: string) {
  const note = "Članarina ne daje oznaku provjere ni Halal oznaku.";
  // The date is written with its own full stop; a sentence that ends with it adds none.
  const ends = until.endsWith(".") ? until : `${until}.`;
  if (kind === "membership-free-30")
    return {
      subject: "Besplatna godina ističe za 30 dana — AhiBizz",
      title: `Basic je besplatan do ${until}`,
      intro: `Tvoja besplatna godina članarine Basic ističe ${ends}`,
      paragraphs: [price, kept],
      note,
    };
  if (kind === "membership-free-7")
    return {
      subject: "Besplatna godina ističe za 7 dana — AhiBizz",
      title: "Još 7 dana besplatno",
      intro: `Tvoja besplatna godina članarine Basic ističe ${ends}`,
      paragraphs: [price, kept],
      note,
    };
  return {
    subject: "Besplatna godina je istekla — AhiBizz",
    title: "Besplatna godina je istekla",
    intro: "Basic više nije besplatan.",
    paragraphs: [
      `Basic košta ${packagePrice("basic")} mjesečno. Naplaćuje se u eurima, karticom, na webu.`,
      "Ništa nije obrisano. Dok ne platiš, ne možeš dodati novu djelatnost, sobu ni vozilo.",
    ],
    note,
  };
}

export function billingMailContent(message: Pick<BillingEmail, "kind" | "url" | "until">) {
  return renderAhiEmail({
    ...billingMailCopy(message.kind, message.until),
    actionLabel: "Plati Basic",
    url: message.url,
  });
}
