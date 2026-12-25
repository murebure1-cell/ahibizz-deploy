import { bosnianForm, msg } from "../../lib/i18n/translate";

/** The noun under each number of "AhiBizz uživo", in the form the number asks for. */
export const liveWords = {
  membersOn: (n: number) =>
    bosnianForm(n, msg("član na AhiBizzu"), msg("člana na AhiBizzu"), msg("članova na AhiBizzu")),
  members: (n: number) => bosnianForm(n, msg("član"), msg("člana"), msg("članova")),
  businesses: (n: number) =>
    bosnianForm(n, msg("djelatnost"), msg("djelatnosti"), msg("djelatnosti")),
  cities: (n: number) => bosnianForm(n, msg("grad"), msg("grada"), msg("gradova")),
  countries: (n: number) => bosnianForm(n, msg("država"), msg("države"), msg("država")),
};
