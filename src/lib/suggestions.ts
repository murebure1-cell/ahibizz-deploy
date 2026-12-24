import type { ActivityRow } from "./activity";
import { categoryPhotoKey } from "./category-look";
import { bosnianForm, msg, type Translate } from "./i18n/translate";

/** "Tražiš transport?": the question of each main category, by the key of its photograph. */
const questions: Readonly<Record<string, string>> = {
  stay: msg("Tražiš smještaj?"),
  auto: msg("Trebaš autoservis?"),
  grocery: msg("Tražiš namirnice?"),
  butcher: msg("Tražiš mesnicu?"),
  health: msg("Tražiš zdravstvenu uslugu?"),
  pets: msg("Trebaš nešto za ljubimca?"),
  repair: msg("Trebaš majstora?"),
  build: msg("Gradiš ili renoviraš?"),
  school: msg("Tražiš kurs ili obuku?"),
  business: msg("Trebaš poslovnu uslugu?"),
  it: msg("Trebaš web ili marketing?"),
  events: msg("Planiraš proslavu?"),
  transport: msg("Tražiš transport?"),
  cleaning: msg("Trebaš čišćenje?"),
  farming: msg("Tražiš nešto iz poljoprivrede?"),
  travel: msg("Planiraš putovanje?"),
  sport: msg("Tražiš gdje trenirati?"),
  islamic: msg("Tražiš nešto za islamske potrebe?"),
  food: msg("Tražiš gdje pojesti?"),
  beauty: msg("Tražiš frizera ili salon?"),
  production: msg("Tražiš proizvođača?"),
  home: msg("Opremaš dom?"),
};
export const serviceQuestion = (category: string | null | undefined): string =>
  questions[categoryPhotoKey(category)] ?? msg("Trebaš uslugu?");

/** The sentence of a suggestion; null when the row does not carry what it says. */
export function suggestionText(row: ActivityRow, t: Translate): string | null {
  const count = row.amount ?? 0;
  if (row.action === "new") {
    const vars = { count, city: row.city ?? "" };
    return row.city
      ? t(
          bosnianForm(
            count,
            msg("{city} i okolina: {count} nova djelatnost ove sedmice."),
            msg("{city} i okolina: {count} nove djelatnosti ove sedmice."),
            msg("{city} i okolina: {count} novih djelatnosti ove sedmice."),
          ),
          vars,
        )
      : t(
          bosnianForm(
            count,
            msg("{count} nova djelatnost ove sedmice."),
            msg("{count} nove djelatnosti ove sedmice."),
            msg("{count} novih djelatnosti ove sedmice."),
          ),
          vars,
        );
  }
  if (row.action === "service" && row.categoryName)
    return t(
      bosnianForm(
        count,
        msg("{category}: {count} djelatnost u tvojoj blizini."),
        msg("{category}: {count} djelatnosti u tvojoj blizini."),
        msg("{category}: {count} djelatnosti u tvojoj blizini."),
      ),
      { count, category: row.categoryName },
    );
  if (row.action === "saved" && row.businessTitle)
    return t("Pogledaj ga dok traje: {business}.", { business: row.businessTitle });
  if (row.action === "week" && row.businessTitle)
    return t(
      row.calls
        ? msg("{business}: {views} {views|pregled|pregleda} i {calls} {calls|poziv|poziva}.")
        : msg("{business}: {views} {views|pregled|pregleda}."),
      { business: row.businessTitle, views: count, calls: row.calls ?? 0 },
    );
  return null;
}
