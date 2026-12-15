import { type BusinessGap, businessGapLabel } from "../../lib/business-completeness";
import { openingState } from "../../lib/opening";
import { type PackageId, packageFreeMonths, packageName } from "../../lib/packages";
import { supportEmail } from "../../lib/support-requests";
import { renderAhiEmail } from "./layout";

/**
 * The one message to a pre-registered person (the owner's decision of 2026-12-03): her business
 * has been added, she gets access when the app opens and is written to then, Basic is free for
 * its first 12 months from that day, and what her business still lacks.
 *
 * It names no day, asks for nothing now and carries no link into the app, which is closed. It
 * says nothing of faith, of consents or of money owed, and it never uses the word "opomena",
 * which in this app means a moderation warning. Written in Bosnian only, like every message the
 * app sends. The list of what is missing is `missingBusinessParts`, the same list the
 * administration previews and the owner later sees as a checklist on the business.
 */
export type PreregistrationMailBusiness = Readonly<{
  title: string;
  /** The subcategory when the business has one, otherwise the main category. */
  category: string | null;
  city: string | null;
  gaps: readonly BusinessGap[];
}>;

function named(business: PreregistrationMailBusiness): string {
  const place = [business.category, business.city].filter(Boolean).join(", ");
  return place ? `„${business.title}“ (${place})` : `„${business.title}“`;
}
function listed(parts: readonly string[]): string {
  return parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} i ${parts.at(-1)}`;
}
const gapList = (gaps: readonly BusinessGap[]) =>
  gaps.map((gap) => businessGapLabel[gap]).join(", ");

/**
 * The sentences of the message, in order; the page that previews it shows exactly these. While
 * the app is closed access waits for the opening; once it is open the person enters at once.
 */
export function preregistrationMailCopy(
  businesses: readonly PreregistrationMailBusiness[],
  accountPackage: PackageId = "basic",
  closed: boolean = openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
) {
  const several = businesses.length > 1;
  const intro =
    businesses.length === 0
      ? "Tvoja pretprijava je dodana na AhiBizz."
      : several
        ? `Tvoje djelatnosti ${listed(businesses.map(named))} su dodane na AhiBizz.`
        : `Tvoja djelatnost ${named(businesses[0] as PreregistrationMailBusiness)} je dodana na AhiBizz.`;
  const paragraphs = [
    closed
      ? "Pristup dobijaš kada otvorimo aplikaciju. Tada ćemo ti pisati kako da uđeš."
      : "Aplikacija je otvorena. Uđi preko „Zaboravljena lozinka” na stranici za prijavu i postavi svoju lozinku.",
  ];
  if (accountPackage === "basic")
    paragraphs.push(
      `${closed ? "Tada dobijaš" : "Uz nalog dobijaš"} i ${packageName("basic")} članarinu, besplatnu prvih ${packageFreeMonths("basic")} mjeseci.`,
    );
  const incomplete = businesses.filter((business) => business.gaps.length > 0);
  for (const business of incomplete)
    paragraphs.push(
      several
        ? `Šta još treba dopuniti za „${business.title}“: ${gapList(business.gaps)}.`
        : `Šta još treba dopuniti: ${gapList(business.gaps)}.`,
    );
  if (closed)
    paragraphs.push(
      incomplete.length > 0
        ? "To ćeš unijeti kada dobiješ pristup. Do tada ne trebaš ništa raditi."
        : "Do tada ne trebaš ništa raditi.",
    );
  else if (incomplete.length > 0) paragraphs.push("To uneseš kad uđeš.");
  return {
    subject: several
      ? "Tvoje djelatnosti su dodane na AhiBizz"
      : "Tvoja djelatnost je dodana na AhiBizz",
    title: several ? "Djelatnosti su dodane" : "Djelatnost je dodana",
    intro,
    paragraphs,
    note: `Ako želiš da obrišemo tvoje podatke, piši na ${supportEmail}.`,
  };
}

/** The message as it is sent. No button: `url` is the site's own address, for the footer. */
export function preregistrationMailContent(message: {
  url: string;
  businesses: readonly PreregistrationMailBusiness[];
  accountPackage?: PackageId;
}) {
  return renderAhiEmail({
    ...preregistrationMailCopy(message.businesses, message.accountPackage),
    url: message.url,
  });
}
