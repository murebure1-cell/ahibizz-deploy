import { islamicPrinciples, meatStandard, personalChoice, whoChecks } from "./about-ahi";
import { msg } from "./i18n/translate";

// Registration has its own step for these rules (owner, 2026-12-12): the request that makes an
// account carries this version and the server writes the acceptance with it, and a registration
// that carries another version is refused (server/auth/rules-consent.ts). So a new version here
// also sends an open registration form back to the step. In the Play edition
// CommunityRulesPrompt asks every signed-in member whose acceptance of this version is not on
// record: everyone after a new version, and accounts made before the step existed.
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
