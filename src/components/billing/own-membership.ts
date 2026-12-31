import { accountDate, homeDayLine, localDate, shortDate } from "../../lib/display-date";
import { intlLocale, type Locale } from "../../lib/i18n/locales";
import { msg, type Translate } from "../../lib/i18n/translate";
import type { PackageId } from "../../lib/packages";
import type { MembershipState } from "../../server/billing/standing";

/** What each membership brings, as the cards of the computer's "Članarina i krediti" say it. */
export const membershipTexts: Record<PackageId, string> = {
  basic: msg("Jedna djelatnost, prvih 12 mjeseci besplatno"),
  startup: msg("Do 3 djelatnosti, 3 reela sedmično"),
  business: msg("Do 10 djelatnosti, reel svaki dan"),
};

/** "20. 1. 2027.", as drawn; the other languages write a date their own way. */
export function billingDay(at: string, locale: Locale): string {
  return locale === "bs" ? `${shortDate(at)} ${accountDate(at).slice(-5)}` : localDate(at, locale);
}

/** "decembar": the whole name of a month; `alone` gives it the capital of a sentence's first word. */
export function monthName(at: string, locale: Locale, alone = false): string {
  const date = new Date(at);
  const name =
    locale === "bs"
      ? // Not every browser carries Bosnian month names: the last word of "Srijeda, 3. decembar".
        (homeDayLine(date, locale).split(" ").at(-1) ?? "")
      : new Intl.DateTimeFormat(`${intlLocale[locale]}-u-ca-gregory-nu-latn`, {
          month: "long",
          timeZone: "Europe/Sarajevo",
        }).format(date);
  return alone ? name.charAt(0).toLocaleUpperCase(intlLocale[locale]) + name.slice(1) : name;
}

/** "Startup, decembar": a monthly payment by the month it was paid in. */
export function paidMonth(name: string, at: string, t: Translate, locale: Locale): string {
  return t("{name}, {month}", { name, month: monthName(at, locale) });
}

export type OwnMembership = {
  /** How the membership stands and until when. */
  line: string;
  tone: "accent" | "warn" | "danger";
  /** What an unpaid membership means and what to do. */
  help?: string;
  /** Where the membership held can be paid now. */
  pay?: string;
};

/** What the member's own card says, for every way a membership can stand (standing.ts). */
export function ownMembership(state: MembershipState, t: Translate, locale: Locale): OwnMembership {
  const basic = "/naplata/placanje?paket=basic";
  if (state.standing === "lapsed")
    return {
      line: t("Besplatna godina je istekla."),
      tone: "danger",
      help: t("Plati Basic da dodaješ djelatnosti, sobe i vozila. Ništa nije obrisano."),
      pay: basic,
    };
  // On hold or past due: a new card pays the same subscription.
  if (state.paymentProblem)
    return {
      line: t("Plaćanje nije prošlo"),
      tone: "danger",
      help: t("Provjeri podatke ili pokušaj drugom karticom. Ako se ponovi, piši podršci."),
      pay: "/naplata/placanje?kartica=1",
    };
  if (state.standing === "free" && state.freeUntil)
    return {
      line: t("Tvoja članarina, besplatno do {date}", {
        date: billingDay(state.freeUntil, locale),
      }),
      tone: "accent",
      // The reminder mails lead here: Basic can be ordered in the last 30 free days.
      pay: state.canBuy.includes("basic") ? basic : undefined,
    };
  const date = state.paidThrough && billingDay(state.paidThrough, locale);
  if (state.cancelAtPeriodEnd)
    return { line: date ? t("Otkazano, važi do {date}", { date }) : t("Otkazano"), tone: "warn" };
  return {
    line: date ? t("Tvoja članarina, do {date}", { date }) : t("Tvoja članarina"),
    tone: "accent",
  };
}
