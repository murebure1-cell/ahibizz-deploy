import type { IconName } from "../components/Icon";
import { IS_PLAY_EDITION } from "./distribution";
import { homePath } from "./front-page";
import { bosnianForm, msg } from "./i18n/translate";
import { investmentPaths } from "./investment";
import { openingPath } from "./opening";
import type { PackageReels } from "./packages";

/**
 * What the landing page says, as drawn on the board "Web početna" and approved on 2026-11-29.
 * The texts are Bosnian and are translated where they are shown. Prices and limits are not
 * here: they come from lib/packages.ts.
 */
export const landingPaths = {
  front: "/",
  enter: homePath,
  signIn: "/prijava",
  register: "/registracija",
  ecosystem: "/ekosistem",
  community: "/zajednica",
  investment: investmentPaths.page,
} as const;

/**
 * The main button of the landing pages. With the app open it leads into the app. While the app
 * is closed for the visitor nothing on these pages leads into it: a guest is asked to register,
 * and a signed-in person, who can open the two pages beside the landing page, is shown where
 * she stands.
 */
export function landingEntry(closed: boolean, signedIn = false): LandingMenuItem {
  if (!closed) return { href: landingPaths.enter, label: msg("Uđi u AhiBizz") };
  return signedIn
    ? { href: openingPath, label: msg("Uskoro otvaramo") }
    : { href: landingPaths.register, label: msg("Registruj se") };
}

/** Said on the landing page while the app is closed, in place of the ways into it. */
export const closedNotice = msg(
  "Otvaramo uskoro. Registruj se i javljamo ti emailom kad otvorimo.",
);
/** The same promise where "Uskoro otvaramo" already stands above it. */
export const closedInvitation = msg("Registruj se i javljamo ti emailom kad otvorimo.");

/** The parts of the landing page the menu jumps to. */
export const landingSections = {
  about: "sta-je-ahibizz",
  owners: "za-vlasnike",
  packages: "paketi",
  questions: "pitanja",
} as const;

export type LandingMenuItem = { href: string; label: string };

/**
 * The landing pages' own menu. On the landing page itself the first four jump within the page;
 * from the pages beside it they lead back to it. A signed-in visitor on those pages does not
 * get the four: the front address shows them the directory home, which has no such parts.
 *
 * The three pages beside the landing page do not exist in the Play edition (next.config.ts
 * closes them), so its menu does not name them: there the header still stands over the open
 * pages while the app is closed, and nothing in it may lead to a closed address.
 */
export function landingMenu(
  onLanding: boolean,
  signedIn = false,
  playEdition: boolean = IS_PLAY_EDITION,
): LandingMenuItem[] {
  const anchor = (id: string) => `${onLanding ? "" : landingPaths.front}#${id}`;
  const pages = playEdition
    ? []
    : [
        { href: landingPaths.ecosystem, label: msg("AHI ekosistem") },
        { href: landingPaths.community, label: msg("AHI zajednica") },
        { href: landingPaths.investment, label: msg("AHI Investment") },
      ];
  if (signedIn && !onLanding) return pages;
  return [
    { href: anchor(landingSections.about), label: msg("Šta je AhiBizz") },
    { href: anchor(landingSections.owners), label: msg("Za vlasnike") },
    { href: anchor(landingSections.packages), label: msg("Paketi") },
    { href: anchor(landingSections.questions), label: msg("Pitanja") },
    ...pages,
  ];
}

type Card = { icon: IconName; title: string; text: string };

export const landingFeatures: readonly Card[] = [
  {
    icon: "search",
    title: msg("Pretraga i mapa"),
    text: msg(
      "Traži po kategoriji, gradu ili imenu i vidi šta je otvoreno sada, na listi ili na mapi.",
    ),
  },
  {
    icon: "shop",
    title: msg("Profil djelatnosti"),
    text: msg(
      "Radno vrijeme, fotografije, jelovnik i porijeklo mesa, uputstva do vrata i vlasnik iza posla.",
    ),
  },
  {
    icon: "calendar",
    title: msg("Termini i rezervacije"),
    text: msg(
      "Zakaži uslugu, rezerviši noćenje ili vozilo. Vlasnik potvrđuje, plaćaš kod djelatnosti.",
    ),
  },
  {
    icon: "message",
    title: msg("Poruke"),
    text: msg("Piši djelatnosti direktno i dogovori sve bez dijeljenja broja telefona."),
  },
  {
    icon: "play",
    title: msg("Reels"),
    text: msg("Kratki video iz djelatnosti: nova ponuda, prostor ili posao koji radiš."),
  },
  {
    icon: "shield",
    title: msg("Ručna provjera"),
    text: msg("Nalozi se odobravaju ručno. Oznaka provjere i Halal oznaka ne kupuju se paketom."),
  },
];

export const landingSteps: readonly { title: string; text: string }[] = [
  {
    title: msg("Napravi nalog"),
    text: msg("Emailom ili Google nalogom. Administracija ga pregleda i odobrava ručno."),
  },
  {
    title: msg("Objavi djelatnost"),
    text: msg("Naziv, lokacija, fotografije i radno vrijeme. Prije objave je kratki pregled."),
  },
  {
    title: msg("Primaj upite"),
    text: msg("Poruke, termini i rezervacije stižu na jedno mjesto, s obavijesti na telefon."),
  },
];

/** Drawn for sisters. None of the three exists yet, so each card says "Uskoro". */
export const landingSisters: readonly Card[] = [
  {
    icon: "search",
    title: msg("Djelatnosti koje vode sestre"),
    text: msg("Posebna oznaka na profilu i filter u pretrazi, da ih nađeš u jednom koraku."),
  },
  {
    icon: "calendar",
    title: msg("Termini kod žena, za žene"),
    text: msg("Saloni, studiji i usluge sa ženskim osobljem jasno su označeni prije nego zakažeš."),
  },
  {
    icon: "shield",
    title: msg("Ti biraš ko ti piše"),
    text: msg("Poruke primaš samo od onih kojima dozvoliš. Blokiranje je jedan dodir."),
  },
];

/** Charging is not switched on; this stands wherever the drawing spoke of paying. */
export const chargingNotice = msg(
  "Naplata još nije uključena. Paket ti do tada uključuje administracija.",
);

/**
 * The questions. While the app is closed the last answer must not say that AhiBizz works in the
 * browser; it says the phone app comes after the opening (the owner's words of 2026-11-29).
 */
export function landingQuestionsFor(
  closed: boolean,
): readonly { question: string; answer: string }[] {
  if (!closed) return landingQuestions;
  return landingQuestions.map((item) =>
    item.question === phoneAppQuestion
      ? {
          ...item,
          answer: msg("Radimo na aplikaciji za Android i iPhone. Stiže nakon što otvorimo web."),
        }
      : item,
  );
}

const phoneAppQuestion = msg("Kad stiže aplikacija za telefon?");

export const landingQuestions: readonly { question: string; answer: string }[] = [
  {
    question: msg("Ko odobrava naloge?"),
    answer: msg(
      "Svaki nalog i svaku djelatnost pregleda čovjek iz administracije prije objave. Tako se zna ko stoji iza svakog profila.",
    ),
  },
  { question: msg("Gdje plaćam paket?"), answer: chargingNotice },
  {
    question: msg("Da li paket daje oznaku provjere ili Halal oznaku?"),
    answer: msg("Ne. Te oznake dobija se samo nakon posebne provjere, bez obzira na paket."),
  },
  {
    question: phoneAppQuestion,
    answer: msg(
      "Radimo na aplikaciji za Android i iPhone. Do tada AhiBizz radi u pregledniku na telefonu i računaru.",
    ),
  },
];

/** "1 djelatnost" for one, "Do 3 djelatnosti" for more; the number is filled in as {count}. */
export function businessLimitText(limit: number): string {
  return limit === 1 ? msg("{count} djelatnost") : msg("Do {count} djelatnosti");
}

/** The Bosnian sentence for a package's Reels; the number is filled in as {count}. */
export function reelsText(reels: PackageReels): string {
  return reels.per === "day"
    ? bosnianForm(
        reels.count,
        msg("{count} reel dnevno"),
        msg("{count} reelsa dnevno"),
        msg("{count} reelova dnevno"),
      )
    : bosnianForm(
        reels.count,
        msg("{count} reel sedmično"),
        msg("{count} reelsa sedmično"),
        msg("{count} reelova sedmično"),
      );
}

/** One card on the pages "AHI ekosistem" and "AHI zajednica". */
export type AhiPart = {
  title: string;
  text: string;
  /**
   * "live" works today, "soon" does not exist yet, "open" has one part that can be used and says
   * which in `stateLabel`; a card without a state says none of these.
   */
  state?: "live" | "soon" | "open";
  stateLabel?: string;
  link?: { href: string; label: string };
};

/** What one of the two pages beside the landing page says, as drawn on "Web AHI". */
export type AhiPageContent = {
  eyebrow: string;
  title: string;
  lead: string;
  /** The lead while the app is closed, when the usual one would say it works. */
  closedLead?: string;
  /** The way to the other of the two pages. */
  other: { href: string; label: string };
  partsEyebrow: string;
  partsTitle: string;
  partsLead?: string;
  parts: readonly AhiPart[];
  /**
   * A section that lists the seven models of lib/investment.ts beside a heading and one
   * sentence. The list itself is not repeated here.
   */
  models?: { eyebrow: string; title: string; text: string; link: { href: string; label: string } };
  closingTitle: string;
  closingText: string;
  signInLabel: string;
};

/**
 * "AHI ekosistem" at /ekosistem. Only AhiBizz works today; the rest says "Uskoro", except "AHI
 * Investment", which takes investors' applications since the owner's decision of 2026-11-29 and
 * says so, with one sentence, no promise and the way to its page.
 * While the app is closed the page draws AhiBizz as "Uskoro" too and uses `closedLead`.
 */
export const ecosystemPage: AhiPageContent = {
  eyebrow: msg("Naša mreža, naša snaga"),
  title: msg("AHI ekosistem"),
  lead: msg("Više dijelova, jedan nalog. AhiBizz radi danas, ostalo dodajemo redom."),
  closedLead: msg("Više dijelova, jedan nalog. AhiBizz otvaramo uskoro, ostalo dodajemo redom."),
  other: { href: landingPaths.community, label: msg("Saznaj više o AHI zajednici") },
  partsEyebrow: msg("Dijelovi"),
  partsTitle: msg("Šta sve čini AHI"),
  partsLead: msg("Svaki dio rješava jednu stvar. Svi se otvaraju istim nalogom."),
  parts: [
    {
      // The product's own name is not translated.
      title: "AhiBizz",
      text: msg(
        "Imenik provjerenih djelatnosti, s porukama, terminima, rezervacijama i reelsima. Ovdje nastaje nalog.",
      ),
      state: "live",
      link: { href: landingPaths.front, label: msg("Pogledaj AhiBizz") },
    },
    {
      title: msg("Ahi zajednica"),
      text: msg("Prostor za članove AhiBizza. Tu ćemo pokretati zajedničke projekte."),
      state: "soon",
    },
    {
      title: msg("Ahi Credits"),
      text: msg(
        "Bodovi za održan termin zakazan u aplikaciji. Nisu novac: ne mogu se kupiti, isplatiti ni prenijeti.",
      ),
      state: "soon",
    },
    {
      title: msg("Ahi bot"),
      text: msg(
        "Pomoćnik koji odgovara na pitanja o aplikaciji i pomaže da brže nađeš šta tražiš.",
      ),
      state: "soon",
    },
    {
      title: msg("AHI Investment"),
      text: msg("Investitori i poduzetnici iz AhiBizza, kroz sedam modela finansiranja."),
      state: "open",
      stateLabel: msg("Prijave investitora"),
      link: { href: landingPaths.investment, label: msg("Pogledaj AHI Investment") },
    },
  ],
  closingTitle: msg("Sve počinje nalogom na AhiBizzu."),
  closingText: msg("Isti nalog vrijedi u pregledniku i u aplikaciji na telefonu."),
  signInLabel: msg("Prijavi se"),
};

/**
 * "AHI zajednica" at /zajednica. Nothing of it exists yet; the page says so at the top. The
 * section on the models says what is planned and that the way of financing is published once
 * it is legally settled: no source of money is named, and never fees or packages.
 */
export const communityPage: AhiPageContent = {
  eyebrow: msg("Uskoro"),
  title: msg("AHI zajednica"),
  lead: msg("Mjesto gdje članovi AhiBizza pokreću stvari zajedno. Otvaramo je kad bude spremna."),
  other: { href: landingPaths.ecosystem, label: msg("Saznaj više o AHI ekosistemu") },
  partsEyebrow: msg("Šta će biti ovdje"),
  partsTitle: msg("Projekti, članovi i objave na jednom mjestu."),
  parts: [
    {
      title: msg("Projekti"),
      text: msg("Ono što pokrećemo zajedno, s jasnim opisom i stanjem svakog projekta."),
    },
    {
      title: msg("Članovi"),
      text: msg("Ljudi i vlasnici djelatnosti koji su već na AhiBizzu."),
    },
    {
      title: msg("Objave"),
      text: msg("Šta je novo u mreži i šta dolazi sljedeće."),
    },
  ],
  models: {
    eyebrow: msg("Podrška poduzetnicima"),
    title: msg("Isti modeli, kroz zajednicu."),
    text: msg(
      "AHI zajednica planira podržavati poduzetnike kroz iste modele kao AHI Investment. Način finansiranja objavljujemo kad bude pravno uređen.",
    ),
    link: { href: landingPaths.investment, label: msg("Pogledaj AHI Investment") },
  },
  closingTitle: msg("Javimo ti kad krene."),
  closingText: msg("Za zajednicu treba nalog na AhiBizzu. Ko ga ima, dobije obavijest prvi."),
  signInLabel: msg("Imam nalog"),
};
