import { renderAhiEmail } from "./layout";

/**
 * The three mails about a place paid with Ahi credits (boards "Mail: Sponzorisano počelo /
 * ističe / isteklo", 2026-12-07; queue: migration 0086). Written in Bosnian only, like every
 * message the app sends. The boards also show how often the place was seen and opened; those
 * numbers are not counted yet, so the mails leave them out rather than guess.
 */
export const sponsoredEmailKinds = [
  "sponsored-started",
  "sponsored-ending",
  "sponsored-ended",
] as const;
export type SponsoredEmail = Readonly<{
  kind: (typeof sponsoredEmailKinds)[number];
  to: string;
  mailId: string;
  /** "Sponzorisano" for that business. */
  url: string;
  business: string;
  /** The place's name, as the owner chose it ("Baner na početnoj"). */
  place: string;
  /** The last day, already written for the reader. */
  until: string;
}>;

const note = "Sponzorisano ne daje oznaku provjere ni Halal oznaku.";

/** The sentences of each mail. */
export function sponsoredMailCopy(
  message: Pick<SponsoredEmail, "kind" | "business" | "place" | "until">,
) {
  const { business, place, until } = message;
  const ends = until.endsWith(".") ? until : `${until}.`;
  if (message.kind === "sponsored-started")
    return {
      subject: `Sponzorisano je počelo: ${business} — AhiBizz`,
      title: "Sponzorisano je počelo.",
      intro: `${business} je sada istaknut s oznakom „Sponzorisano”.`,
      details: [
        { label: "Mjesto", value: place },
        { label: "Traje do", value: until },
      ],
      actionLabel: "Pogledaj Sponzorisano",
      note,
    };
  if (message.kind === "sponsored-ending")
    return {
      subject: `Sponzorisano ističe za 3 dana: ${business} — AhiBizz`,
      title: "Sponzorisano ističe za 3 dana.",
      intro: `${place} za ${business} traje do ${ends}`,
      paragraphs: ["Mjesto možeš produžiti Ahi kreditima na ahibizz.com."],
      actionLabel: "Produži na ahibizz.com",
      note,
    };
  return {
    subject: `Sponzorisano je isteklo: ${business} — AhiBizz`,
    title: "Sponzorisano je isteklo.",
    intro: `${place} za ${business} završio je ${ends} Djelatnost ostaje vidljiva kao i prije.`,
    paragraphs: [
      "U aplikaciji nema plaćanja. Mjesto prikaza se uključuje i plaća Ahi kreditima na ahibizz.com.",
    ],
    actionLabel: "Produži na ahibizz.com",
    note,
  };
}

export function sponsoredMailContent(message: Omit<SponsoredEmail, "to" | "mailId">) {
  return renderAhiEmail({ ...sponsoredMailCopy(message), url: message.url });
}
