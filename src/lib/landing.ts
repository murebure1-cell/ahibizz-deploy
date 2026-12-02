import type { IconName } from "../components/Icon";
import { ahiDefinition } from "./about-ahi";
import { IS_PLAY_EDITION } from "./distribution";
import { homePath } from "./front-page";
import { bosnianForm, msg } from "./i18n/translate";
import { investmentPaths } from "./investment";
import { openingPath } from "./opening";
import { type PackageReels, unitCeiling } from "./packages";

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
    { href: anchor(landingSections.packages), label: msg("Članarine") },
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
    text: msg(
      "Nalozi se odobravaju ručno. Oznaka provjere i Halal oznaka ne kupuju se članarinom.",
    ),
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

/**
 * Charging is not switched on; this stands wherever the drawing spoke of paying. The paid
 * membership is called "članarina" on every screen (the owner's decision of 2026-11-30: the
 * business is registered as an association); the package names stay Basic, Startup, Business.
 */
export const chargingNotice = msg(
  "Naplata još nije uključena. Članarinu ti do tada uključuje administracija.",
);

/** Beside the charging notice: whatever membership an account holds, the app shows it too. */
export const membershipInApp = msg("Članarina se odmah vidi i u aplikaciji.");

/** The install card on the landing page (WebPocetna, 2026-11-30). The stores are not live. */
export const landingInstall = {
  title: msg("Instaliraj AhiBizz već sada"),
  text: msg(
    "Radi kao aplikacija, odmah s početnog ekrana. Aplikacije za Play Store i App Store stižu uskoro.",
  ),
  stores: ["Google Play", "App Store"],
  soon: msg("uskoro"),
  action: msg("Instaliraj"),
  href: "/instaliraj",
} as const;

/**
 * The questions. While the app is closed the last answer must not say that AhiBizz already works
 * in the browser: it can be installed now and works from the home screen once we open (the
 * owner's words of 2026-11-29; the install card of 2026-11-30).
 */
export function landingQuestionsFor(
  closed: boolean,
): readonly { question: string; answer: string }[] {
  if (!closed) return landingQuestions;
  return landingQuestions.map((item) =>
    item.question === phoneAppQuestion
      ? {
          ...item,
          answer: msg(
            "Radimo na aplikacijama za Play Store i App Store. Već sada možeš instalirati AhiBizz iz preglednika; kad otvorimo, radi kao aplikacija s početnog ekrana.",
          ),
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
  {
    question: msg("Gdje plaćam članarinu?"),
    answer: msg(
      "Naplata još nije uključena. Članarinu ti do tada uključuje administracija, a odmah se vidi i u aplikaciji na telefonu, na istom nalogu.",
    ),
  },
  {
    question: msg("Da li članarina daje oznaku provjere ili Halal oznaku?"),
    answer: msg("Ne. Te oznake dobija se samo nakon posebne provjere, bez obzira na članarinu."),
  },
  {
    question: phoneAppQuestion,
    answer: msg(
      "Radimo na aplikacijama za Play Store i App Store. Do tada instaliraj AhiBizz iz preglednika: radi kao aplikacija, s početnog ekrana telefona ili računara.",
    ),
  },
];

/** "1 djelatnost" for one, "Do 3 djelatnosti" for more; the number is filled in as {count}. */
export function businessLimitText(limit: number): string {
  return limit === 1 ? msg("{count} djelatnost") : msg("Do {count} djelatnosti");
}

/** Rooms or vehicles one business may list under a membership; the number is filled in as {count}. */
export function unitLimitText(limit: number): string {
  if (limit >= unitCeiling) return msg("Sobe i vozila bez ograničenja");
  return limit === 1
    ? msg("{count} soba ili vozilo po djelatnosti")
    : msg("Do {count} sobe ili vozila po djelatnosti");
}

/** The free months of Basic, then its price; {count} and {price} are filled in. */
export const freeThenPriceText = msg("Prvih {count} mjeseci besplatno, zatim {price}");

/**
 * The Enterprise offer as drawn on "Web početna" (2026-11-30): terms by agreement, a way to
 * write to us and no checkout. Its frame is a decoration of the profile, never a badge.
 */
export const landingEnterprise = {
  pill: msg("Za veće poslovanje"),
  price: msg("Po dogovoru"),
  text: msg(
    "Za one koji vode više djelatnosti. Uslove dogovaramo zajedno, prema tvojim djelatnostima.",
  ),
  action: msg("Javi nam se"),
  includesLead: msg("Sve iz Businessa, plus:"),
  includes: [
    msg("Djelatnosti bez ograničenja"),
    msg("Napredna analitika: konkurencija u gradu, mjesečni izvještaj i izvoz"),
    msg("Poseban okvir profilne slike"),
    msg("Isticanje na vrhu kategorije i na naslovnoj"),
    msg("Profesionalno snimanje fotografija i videa za reels, npr. jednom mjesečno"),
    msg("Lični savjetnik i prioritetna podrška"),
  ],
  frameNote: msg("Okvir je ukras profila, nije oznaka provjere."),
  /** A made-up business, the same in every language, that shows the frame. */
  frameSample: { initials: "PD", name: "Pekara Dženana" },
} as const;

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
  /** "Naša vizija": the plan of one association and its headquarters, with the owner's 3D model. */
  vision?: CommunityVision;
  closingTitle: string;
  closingText: string;
  signInLabel: string;
};

/**
 * "AHI ekosistem" at /ekosistem. Only AhiBizz works today; the rest says "Uskoro", except "AHI
 * Investment", which takes investors' applications since the owner's decision of 2026-11-29 and
 * says so, with one sentence, no promise and the way to its page.
 * While the app is closed the page draws AhiBizz as "Uskoro" too.
 */
export const ecosystemPage: AhiPageContent = {
  eyebrow: msg("Naša mreža, naša snaga"),
  title: msg("AHI ekosistem"),
  // What AHI ekosistem is, in the owner's words (lib/about-ahi.ts); it is true open or closed.
  lead: ahiDefinition,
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

/** One room planned in the headquarters. */
export type PlannedSpace = { icon: IconName; title: string; text: string };

/**
 * "Naša vizija" on /zajednica, asked for by the owner on 2026-12-02: one big association whose
 * members help each other, and the headquarters that brings it together, shown as his 3D model.
 * It is a plan. The note says the picture is a concept and that no money is collected for it;
 * no source of money is named, and never fees or packages (AGENTS.md).
 */
export type CommunityVision = {
  eyebrow: string;
  title: string;
  text: string;
  model: HeadquartersModelContent;
  spacesTitle: string;
  spaces: readonly PlannedSpace[];
  note: string;
  cta: string;
};

/** The still picture of the model and the 3D viewer that opens from it. */
export type HeadquartersModelContent = {
  poster: { src: string; phoneSrc: string; width: number; height: number; alt: string };
  open: string;
  openHint: string;
  dialogTitle: string;
  close: string;
  loading: string;
  /** {loaded} and {total} are megabytes, written by the viewer. */
  progress: string;
  assembling: string;
  failed: string;
  /** WebGL is missing or the viewer could not be started on this device. */
  unsupported: string;
  retry: string;
  hint: string;
  viewsLabel: string;
  tour: string;
  views: { ugao: string; ulaz: string; kafeterija: string; ptica: string };
  timeLabel: string;
  times: { dan: string; sumrak: string; noc: string };
  canvasLabel: string;
};

/** Where the model and its decoder are served from (public/3d). */
export const headquartersAssets = {
  model: "/3d/sjediste.glb",
  decoder: "/3d/draco/",
  poster: "/3d/sjediste-poster.webp",
  posterPhone: "/3d/sjediste-poster-mala.webp",
  /** The model's size in bytes, for the loading bar when the server does not say it. */
  modelBytes: 6035712,
} as const;

export const communityVision: CommunityVision = {
  eyebrow: msg("Naši planovi"),
  title: msg("Naša vizija"),
  text: msg(
    "Želimo izgraditi jedno veliko udruženje čiji se članovi međusobno pomažu, i sjedište koje nas okuplja, kao na prikazu ispod. Allahovom dozvolom, jednog dana će se to ostvariti. Ovo su naši planovi, a ti možeš biti dio njih.",
  ),
  model: {
    poster: {
      src: headquartersAssets.poster,
      phoneSrc: headquartersAssets.posterPhone,
      width: 1600,
      height: 900,
      alt: msg(
        "Idejni prikaz sjedišta AhiBizza u sumrak: staklena zgrada na tri sprata s osvijetljenim natpisom ahibizz, drveće i ljudi ispred ulaza.",
      ),
    },
    open: msg("Pogledaj 3D model"),
    openHint: msg("Oko 6 MB. Okreći zgradu i biraj pogled."),
    dialogTitle: msg("Sjedište u 3D"),
    close: msg("Zatvori"),
    loading: msg("Učitavam 3D model…"),
    progress: msg("Učitavam 3D model… {loaded} od {total} MB"),
    assembling: msg("Slažem zgradu…"),
    failed: msg("Model se nije učitao."),
    unsupported: msg("Tvoj uređaj ne može prikazati 3D model."),
    retry: msg("Pokušaj ponovo"),
    hint: msg("Prevuci za okretanje · točkić ili dva prsta za zum"),
    viewsLabel: msg("Pogled"),
    tour: msg("Vožnja oko zgrade"),
    views: {
      ugao: msg("Preko ugla"),
      ulaz: msg("Ulaz i parking"),
      kafeterija: msg("Kafeterija"),
      ptica: msg("Odozgo"),
    },
    timeLabel: msg("Doba dana"),
    times: { dan: msg("Dan"), sumrak: msg("Sumrak"), noc: msg("Noć") },
    canvasLabel: msg("3D model sjedišta. Prevuci ili koristi strelice za pomjeranje pogleda."),
  },
  spacesTitle: msg("Šta planiramo u sjedištu"),
  spaces: [
    {
      icon: "message",
      title: msg("Kancelarije za pregovore"),
      text: msg("Mirno mjesto za dogovore između članova i partnera."),
    },
    {
      icon: "people",
      title: msg("Kancelarije za članove"),
      text: msg("Prostor u kojem članovi rade i primaju ljude."),
    },
    {
      icon: "board",
      title: msg("Konferencijske sale"),
      text: msg("Za sastanke, prezentacije i okupljanja zajednice."),
    },
    {
      icon: "help",
      title: msg("Prostorije za savjetodavne i poslovne razgovore"),
      text: msg("Savjet od iskusnijih članova, licem u lice."),
    },
    {
      icon: "grid",
      title: msg("Coworking prostor"),
      text: msg("Zajednički radni stolovi za članove koji rade sami."),
    },
    {
      icon: "book",
      title: msg("Sala za edukacije i radionice"),
      text: msg("Predavanja, kursevi i radionice za članove."),
    },
    {
      icon: "moon",
      title: msg("Prostor za namaz"),
      text: msg("Mirna prostorija za namaz tokom radnog dana."),
    },
    {
      icon: "coffee",
      title: msg("Kafeterija i snack bar"),
      text: msg("Kafa, nešto za pojesti i razgovor između sastanaka."),
    },
    {
      icon: "ball",
      title: msg("Teniski teren"),
      text: msg("Sport i druženje na otvorenom."),
    },
    {
      icon: "paddle",
      title: msg("Stolni tenis"),
      text: msg("Kratka pauza i igra s kolegama."),
    },
    {
      icon: "car",
      title: msg("Parking"),
      text: msg("Mjesta za članove i goste."),
    },
  ],
  note: msg(
    "Prikaz je idejno rješenje, a ne projekat u izgradnji. Za sjedište sada ne prikupljamo novac.",
  ),
  cta: msg("Budi dio zajednice"),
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
  vision: communityVision,
  closingTitle: msg("Javimo ti kad krene."),
  closingText: msg("Za zajednicu treba nalog na AhiBizzu. Ko ga ima, dobije obavijest prvi."),
  signInLabel: msg("Imam nalog"),
};

/**
 * The two parts drawn on "Web početna" on 2026-11-30 between "Za sestre" and the packages. The
 * menu does not name them: its seven links already fill the header at the drawing's width.
 */
export const landingShowcase = { bot: "ahi-bot", set: "ahibizz-set" } as const;

/**
 * "Ahi bot" (Uskoro): a made-up conversation about a small bakery and its estimate. Nothing of
 * it works yet, it is no offer of financing, and the figures are an example only.
 */
export const landingBot = {
  title: msg("Ne znaš napisati biznis plan? Ahi bot ti pomaže."),
  lead: msg(
    "Imaš ideju, a ne znaš odakle početi. Ahi bot postavlja pitanja i pravi okvirne proračune umjesto tebe.",
  ),
  steps: [
    {
      title: msg("Opišeš ideju svojim riječima"),
      text: msg("Šta želiš raditi, gdje i s čim počinješ. Ne treba ti stručni jezik."),
    },
    {
      title: msg("Ahi bot pita šta fali i analizira lokaciju"),
      text: msg("Konkurencija u blizini iz AhiBizza, prolaznost, kirija i dozvole koje trebaš."),
    },
    {
      title: msg("Dobiješ procjenu ulaganja i biznis plan"),
      text: msg(
        "Koliko imaš, koliko treba i prijedlog AHI modela finansiranja. Plan preuzmeš kao PDF. Slanje investitorima stiže uskoro.",
      ),
    },
  ],
  mockLabel: msg(
    "Primjer razgovora s Ahi botom i procjena: ukupno oko 38.000 KM, tvoja sredstva 35 posto, potrebno ulaganje 65 posto",
  ),
  mockTopic: msg("Biznis plan · mala pekara"),
  chat: [
    { from: "bot", text: msg("Opiši ideju svojim riječima.") },
    { from: "you", text: msg("Želim otvoriti malu pekaru u Zenici.") },
    { from: "bot", text: msg("U krugu od 500 m su 3 pekare. Koliko imaš ušteđevine?") },
    { from: "you", text: msg("Oko 13.300 KM.") },
  ],
  total: msg("Ukupno za početak"),
  estimate: msg("procjena"),
  ringLabel: msg("ulaganje"),
  own: msg("Tvoja sredstva"),
  needed: msg("Potrebno ulaganje"),
  suggestion: msg("Prijedlog: Murabaha za opremu, Mudaraba ili Mušaraka za ostalo."),
  noteLabel: msg("Napomena o procjeni"),
  note: msg(
    "Ovo je samo procjena, izračunata na osnovu podneblja i trenutnih cijena. Svaki uspjeh je od Allaha.",
  ),
  noteSmall: msg("Proračuni su okvirni i mijenjaju se s cijenama."),
  /** The example's figures in KM; the two shares are 35 and 65 per cent of the total. */
  sample: { total: 38_000, own: 13_300, needed: 24_700, ownShare: 35 },
} as const;

/** Where the pictures of the AhiBizz set are, each as 1536 by 1024 and as 768 by 512 WebP. */
export const brandSetPath = "/brand/set";

/** The small picture as `src` and both sizes as `srcSet`, for one picture of the set. */
export function brandSetImage(name: string): { src: string; srcSet: string } {
  const base = `${brandSetPath}/${name}`;
  return { src: `${base}-768.webp`, srcSet: `${base}-768.webp 768w, ${base}.webp 1536w` };
}

type SetPicture = { image: string; alt: string };

/**
 * "AhiBizz set" (Uskoro): clothes, a planner, a leather bag and small things with our mark. The
 * pictures are illustrations; the set is not on sale, so it has no price and nothing to buy.
 */
export const landingSet = {
  title: msg("Brend koji se nosi i koristi."),
  lead: msg(
    "Iza aplikacije su ljudi koji rade svaki dan. Za njih smo pripremili odjeću, rokovnik, kožne torbe i sitnice s našim znakom.",
  ),
  hero: {
    image: "kompletan-set",
    alt: msg(
      "Kompletan AhiBizz set u grafitu i mintu: polo majica, majica, rokovnik, hemijska, šolja, privjesak, kačket i torba",
    ),
  } satisfies SetPicture,
  sloganEyebrow: msg("Na svakom komadu"),
  slogan: [msg("Pronađimo jedne druge,"), msg("jačajmo jedne druge.")],
  planner: {
    eyebrow: msg("Rokovnik"),
    title: msg("Rokovnik za tvoj posao, ne za policu."),
    text: msg(
      "Stranice su složene za malu djelatnost. Upišeš rukom, a na kraju mjeseca vidiš cijelu sliku.",
    ),
    cover: {
      image: "rokovnik-i-hemijska",
      alt: msg(
        "Grafitni AhiBizz rokovnik s mint gumicom, uzorkom, logom i sloganom, uz grafitnu hemijsku",
      ),
    } satisfies SetPicture,
    pagesLabel: msg("Stranice rokovnika"),
    pages: [
      {
        image: "rokovnik-prihodi-rashodi",
        alt: msg("Otvoren rokovnik: stranice Prihodi i Rashodi"),
        title: msg("Prihodi i rashodi"),
        text: msg("Šta je ušlo, šta je izašlo i razlika na kraju mjeseca."),
      },
      {
        image: "rokovnik-dugovi-povrat",
        alt: msg("Otvoren rokovnik: stranice Ko duguje meni i Povrat dugova po ratama"),
        title: msg("Ko duguje meni"),
        text: msg("Ko ti duguje i koliko, pa povrat rata po rata, s datumom svake."),
      },
      {
        image: "rokovnik-clanarine-obracun",
        alt: msg("Otvoren rokovnik: stranice Uplata članarina i Kraj mjeseca"),
        title: msg("Članarine i kraj mjeseca"),
        text: msg("Ko je platio koji mjesec i stanje kad se mjesec zatvori."),
      },
      {
        image: "rokovnik-pripada-godina",
        alt: msg("Otvoren rokovnik: stranice Ovaj rokovnik pripada i Godina na jednom mjestu"),
        title: msg("Godina na jednom mjestu"),
        text: msg("Svaki mjesec u jednom redu i cilj za ovu godinu."),
      },
    ],
  },
  bag: {
    eyebrow: msg("Kožna poslovna torba"),
    title: msg("Za one koji posao nose sa stilom."),
    text: msg("Crna zrnata koža, patent i prednji džep. Logo utisnut, diskretno, uz mint detalj."),
    label: msg(
      "Ilustracija: crna kožna torba za laptop i dokumente, viđena sprijeda, viša, sa dvije ručke, patentom po vrhu, dugim prednjim džepom i utisnutom riječi ahibizz",
    ),
    points: [
      {
        title: msg("Za laptop i dokumente"),
        text: msg("Viša, da stanu laptop i fascikle; patent po vrhu i dugi prednji džep."),
      },
      { title: msg("Ručke i karike"), text: msg("Dvije ručke i karike za remen preko ramena.") },
    ],
  },
  items: [
    {
      image: "polo-majice",
      alt: msg("Polo majice s kragnom u grafitu i mintu s AhiBizz logom"),
      title: msg("Polo majice"),
      text: msg("S kragnom, u grafitu i mintu. Za radnju, sajam ili sastanak."),
    },
    {
      image: "majice",
      alt: msg("Majice bez kragne: mint s logom i grafitna sa znakom i sloganom"),
      title: msg("Majice"),
      text: msg("Mint s logom i grafitna sa sloganom. Za svaki dan."),
    },
    {
      image: "duks-i-jakna",
      alt: msg(
        "Grafitni duks s mint vezicama i grafitna jakna s mint patentom, oboje s AhiBizz logom",
      ),
      title: msg("Duks i jakna"),
      text: msg("Grafit s mint detaljima, za hladnije dane i teren."),
    },
    {
      image: "solje",
      alt: msg("Šolje u grafitu i mintu s AhiBizz logom"),
      title: msg("Šolje"),
      text: msg("Za prvu kafu u radnji ili kancelariji."),
    },
    {
      image: "privjesci",
      alt: msg("Privjesci: grafitna koža, mint koža i metal s AhiBizz znakom i logom"),
      title: msg("Privjesci"),
      text: msg("Koža ili metal, sa znakom AhiBizza. Za ključeve radnje."),
    },
    {
      image: "torba-boca-kacket",
      alt: msg("Platnena torba sa sloganom, termos boca i kačket s AhiBizz znakom"),
      title: msg("Torba, boca i kačket"),
      text: msg("Platnena torba sa sloganom, termos boca i kačket za teren."),
    },
    {
      image: "poklon-kutija",
      alt: msg(
        "Grafitna poklon kutija s AhiBizz uzorkom, logom i sloganom, u njoj rokovnik, hemijska, šolja i privjesak",
      ),
      title: msg("Poklon kutija"),
      text: msg(
        "Rokovnik, hemijska, šolja i privjesak u jednoj kutiji. Za poslovnog prijatelja ili novog člana.",
      ),
    },
  ],
  note: msg("Prikazi proizvoda su ilustracije. Set još nije u prodaji."),
} as const;
