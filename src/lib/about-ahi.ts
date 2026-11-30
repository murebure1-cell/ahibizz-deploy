import { msg } from "./i18n/translate";

/**
 * What AHI ekosistem and AhiBizz are, in the owner's own words of 2026-11-30 (he dictated the
 * substance and approved this wording). It is shown on /o-nama, its first sentences lead
 * /ekosistem, and the rules in lib/community-rules.ts repeat the same sentences. Change it only
 * with his word.
 */
export const ahiDefinition = msg(
  "AHI ekosistem je platforma koja promoviše isključivo poslovne djelatnosti muslimana i muslimanki praktičara. Pomažemo im da ojačaju, prošire postojeće i otvore nove djelatnosti. Kad jačamo pojedinca, jačamo i cijelu zajednicu.",
);

export const ahiBizzRole = msg(
  "AhiBizz je aplikacija AHI ekosistema: mjesto na kojem te djelatnosti možete pronaći, upoznati i s njima poslovati.",
);

export const islamicPrinciples = msg(
  "Svako poslovanje na platformi, u bilo kojem smjeru, odvija se isključivo po islamskim principima: bez kamate i bez drugih stvari koje su nam zabranjene.",
);

export const whoChecks = msg(
  "Provjeru vrše korisnici AHI platforme: od posjetilaca i kupaca vaših djelatnosti do internih inspekcija AhiBizza. Interne inspekcije čine volonteri projekta AHI ekosistem.",
);

export const meatStandard = msg(
  "Ugostiteljski objekti i drugi koji nude meso ističu porijeklo mesa koje koriste. Minimalni uslov je halal certifikat, ili da je onaj ko kolje poznat po tome da klanje obavlja po islamskim propisima. To može biti sam vlasnik, na primjer mesar koji kolje za svoju mesnicu, ili dobavljač koji kolje i meso šalje dalje. Ako se utvrdi da nešto ne odgovara ovom standardu, slijedi opomena, kao i za ostala pravila.",
);

export const personalChoice = msg(
  "Halal certifikat je minimum. Neki zbog svojih uvjerenja ne jedu ni ono što ima halal certifikat. To je odluka svakog posjetioca i kupca i ne utiče na djelatnost koja posluje uz halal certifikat.",
);

export type AboutSection = {
  title: string;
  paragraphs: readonly string[];
  /** A numbered list after the first paragraph. */
  list?: readonly string[];
  /** Paragraphs after the list. */
  after?: readonly string[];
};

export const aboutSections: readonly AboutSection[] = [
  {
    title: msg("Poslovanje po islamskim principima"),
    paragraphs: [islamicPrinciples],
  },
  {
    title: msg("Ko može pristupiti"),
    paragraphs: [msg("Prijava je otvorena svima. Uslovi za pristup su:")],
    list: [
      msg("da je osoba musliman ili muslimanka praktičar;"),
      msg(
        "da posluje po islamskim principima, bez ičega što je u islamu zabranjeno: alkohola, svinjetine, prodaje nelegalnih stvari, nargila i slično.",
      ),
    ],
    after: [msg("Ovo su pravila naše zajednice i njihovo poštivanje se provjerava.")],
  },
  {
    title: msg("Ko provjerava"),
    paragraphs: [whoChecks],
  },
  {
    title: msg("Opomene i suspenzija"),
    paragraphs: [
      msg(
        "Želimo čistu zajednicu u svemu. Ako se utvrdi kršenje pravila, slijede sankcije: prvo tri opomene, a zatim suspenzija sa stranice.",
      ),
    ],
  },
  {
    title: msg("Standard za meso"),
    paragraphs: [meatStandard, personalChoice],
  },
  {
    title: msg("Naša priča"),
    paragraphs: [
      msg(
        "Na ovom projektu radili smo sedam godina, kroz mnogo pokušaja, da bismo napravili zajednicu preko koje možemo halal poslovati i jačati svoja poslovanja, a time i pojedince i zajednicu. Želimo da se usavršavamo u svom poslu, da se širimo i da što više ljudi vidi da se može poslovati po islamskim principima.",
      ),
    ],
  },
];
