import type { Locale } from "../../lib/i18n/locales";
import { bosnian, msg, type Translate } from "../../lib/i18n/translate";
import { countryLabel } from "../../lib/people";
import type { PublicBusinessView } from "../../lib/public-business";

/**
 * The business's street, city and country in one line, as `businessLocationLabel` writes it,
 * but with the country named by `countryLabel`: in Bosnian from the app's own list. The cards and
 * the profile are drawn on the server and again in the browser, and a browser without Bosnian
 * region names (Chromium) wrote "Bosnia & Herzegovina" where the server wrote "Bosna i
 * Hercegovina", so the text did not match and React redrew the page (local check, 2026-12-11).
 */
export function businessPlaceLabel(
  business: PublicBusinessView,
  locale: Locale = "bs",
  t: Translate = bosnian,
): string {
  const code = business.countryCode?.trim().toUpperCase() ?? "";
  const country = /^[A-Z]{2}$/.test(code) ? countryLabel(code, locale) : "";
  const values = [business.addressLine?.trim(), business.city?.trim(), country].filter(
    (item): item is string => Boolean(item),
  );
  const unique = [
    ...new Map(values.map((value) => [value.toLocaleLowerCase("bs"), value])).values(),
  ];
  return unique.join(", ") || t(msg("Lokacija nije unesena."));
}
