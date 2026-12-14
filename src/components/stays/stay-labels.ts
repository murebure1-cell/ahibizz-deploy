import { bosnianForm, msg } from "../../lib/i18n/translate";
import type { StayUnit } from "../../lib/stays";

/** "2 noćenja": Bosnian counts in three forms, each translation in its own. */
export function nightsText(count: number) {
  return bosnianForm(count, msg("{count} noćenje"), msg("{count} noćenja"), msg("{count} noćenja"));
}

/** "4 kreveta". */
export function bedsText(count: number) {
  return bosnianForm(count, msg("{count} krevet"), msg("{count} kreveta"), msg("{count} kreveta"));
}

export const unitKinds: Record<StayUnit["type"], string> = {
  room: msg("Soba"),
  apartment: msg("Apartman"),
};

/** "3 osobe": everyone who comes, adults and children together. */
export function guestsText(count: number) {
  return bosnianForm(count, msg("{count} osoba"), msg("{count} osobe"), msg("{count} osoba"));
}

/** "Odrasli: 2 · Djeca: 1"; children are named only when some come. */
export function guestsLine(children: number) {
  return children > 0 ? msg("Odrasli: {adults} · Djeca: {children}") : msg("Odrasli: {adults}");
}

/** "do 4 osobe": how many people a unit takes, beside its beds. */
export function capacityText(count: number) {
  return bosnianForm(
    count,
    msg("do {count} osobe"),
    msg("do {count} osobe"),
    msg("do {count} osoba"),
  );
}

/** The same limit as a sentence under the counters. */
export function capacitySentence(count: number) {
  return bosnianForm(
    count,
    msg("Ova jedinica prima najviše {count} osobu."),
    msg("Ova jedinica prima najviše {count} osobe."),
    msg("Ova jedinica prima najviše {count} osoba."),
  );
}
