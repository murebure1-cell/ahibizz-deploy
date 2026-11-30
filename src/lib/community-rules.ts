import { islamicPrinciples, meatStandard, personalChoice, whoChecks } from "./about-ahi";
import { msg } from "./i18n/translate";

// A new version asks every signed-in member to accept the rules again (CommunityRulesPrompt).
// 2026-11-30: the owner's rules of the AHI community (conditions, Islamic principles, meat
// standard, who checks, warnings and suspension) come first.
export const COMMUNITY_RULES_VERSION = "2026-11-30";

export const communityRules = [
  msg(
    "Prijava je otvorena svima. Uslov za pristup je da je osoba musliman ili muslimanka praktičar.",
  ),
  islamicPrinciples,
  msg(
    "Djelatnost ne smije uključivati ništa što je u islamu zabranjeno: alkohol, svinjetinu, prodaju nelegalnih stvari, nargile i slično.",
  ),
  meatStandard,
  personalChoice,
  whoChecks,
  msg("Za kršenje pravila slijede prvo tri opomene, a zatim suspenzija sa stranice."),
  msg(
    "Objavljuj tačne podatke i sadržaj koji imaš pravo dijeliti. Tuđe privatne podatke objavi samo uz dozvolu.",
  ),
  msg(
    "Zabranjeni su uznemiravanje, prijetnje, govor mržnje, seksualno iskorištavanje djece, nezakonit sadržaj, prevare i neželjene poruke.",
  ),
  msg(
    "Sadržaj ili korisnika možeš prijaviti podršci. Sagovornika možeš blokirati u porukama. AhiBizz može ukloniti sadržaj ili ograničiti nalog zbog povrede pravila.",
  ),
];
