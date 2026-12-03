import type { IconName } from "../components/Icon";
import { ahiDefinition } from "./about-ahi";
import { IS_PLAY_EDITION } from "./distribution";
import { homePath } from "./front-page";
import { bosnianForm, msg } from "./i18n/translate";
import { investmentPaths } from "./investment";
import { openingPath } from "./opening";
import { type PackageReels, unitCeiling } from "./packages";

/**
 * What the landing page says, as drawn on the boards "Web početna" and "Web početna mobilna"
 * and approved by the owner on 2026-12-02 ("Sviđa mi se"). The texts are Bosnian and are
 * translated where they are shown. Prices and limits are not here: they come from
 * lib/packages.ts.
 *
 * "Šta sve možeš", "Zašto AhiBizz" and the five steps say what lib/landing-tour.ts holds.
 *
 * The fixed positioning (owner): AhiBizz isključivo promoviše djelatnosti muslimana i
 * muslimanki, praktičara; koristiti ga može svako. Nothing here says that anyone's faith or
 * practice is checked: the administration reviews a business, never a person's faith.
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
/** The same promise where "Otvaramo uskoro." already stands above it. */
export const closedInvitation = msg("Registruj se i javljamo ti emailom kad otvorimo.");

/** The parts of the landing page the menu jumps to, in the menu's order. */
export const landingSections = {
  about: "sta-je-ahibizz",
  features: "mogucnosti",
  owners: "za-vlasnike",
  packages: "clanarine",
  questions: "pitanja",
} as const;

/** The other parts of the landing page that a link on it jumps to; the menu does not name them. */
export const landingAnchors = {
  why: "zasto-ahibizz",
  sisters: "za-sestre",
  bot: "ahi-bot",
  community: "ahi-zajednica",
} as const;

/**
 * One link of the landing pages' menu. `group: "ahi"` gathers the three AHI pages under one
 * "AHI" button on a wide screen and under one heading in the phone's panel.
 */
export type LandingMenuItem = { href: string; label: string; group?: "ahi" };

/** The heading of the menu's AHI group; a name, the same in every language. */
export const landingMenuGroup = "AHI";

/**
 * The landing pages' own menu. On the landing page itself the five anchors jump within the
 * page; from the pages beside it they lead back to it. A signed-in visitor on those pages does
 * not get the anchors: the front address shows them the directory home, which has no such parts.
 *
 * The three AHI pages do not exist in the Play edition (next.config.ts closes them), so its menu
 * does not name them: there the header still stands over the open pages while the app is
 * closed, and nothing in it may lead to a closed address.
 */
export function landingMenu(
  onLanding: boolean,
  signedIn = false,
  playEdition: boolean = IS_PLAY_EDITION,
): LandingMenuItem[] {
  const anchor = (id: string) => `${onLanding ? "" : landingPaths.front}#${id}`;
  const pages: LandingMenuItem[] = playEdition
    ? []
    : [
        { href: landingPaths.ecosystem, label: msg("AHI ekosistem"), group: "ahi" },
        { href: landingPaths.community, label: msg("AHI zajednica"), group: "ahi" },
        { href: landingPaths.investment, label: msg("AHI Investment"), group: "ahi" },
      ];
  if (signedIn && !onLanding) return pages;
  return [
    { href: anchor(landingSections.about), label: msg("Šta je AhiBizz") },
    { href: anchor(landingSections.features), label: msg("Mogućnosti") },
    { href: anchor(landingSections.owners), label: msg("Za vlasnike") },
    { href: anchor(landingSections.packages), label: msg("Članarine") },
    { href: anchor(landingSections.questions), label: msg("Pitanja") },
    ...pages,
  ];
}

/**
 * The heading. The two labels beside the phone are part of the picture (aria-hidden): a
 * made-up craftsman and a confirmed appointment. Names of businesses are not translated.
 */
export const landingHero = {
  eyebrow: msg("Bosna i Hercegovina i dijaspora"),
  title: msg("Djelatnosti muslimana i muslimanki, na jednom mjestu."),
  /** The page's title in the browser and in search results. */
  metaTitle: msg("Djelatnosti muslimana i muslimanki, na jednom mjestu"),
  lead: msg(
    "AhiBizz isključivo promoviše djelatnosti muslimana i muslimanki, praktičara. Pronađi restoran, majstora, smještaj ili vozilo, zakaži termin i piši vlasniku. Koristiti ga može svako.",
  ),
  /** The second button while the app is open. */
  publish: msg("Objavi djelatnost"),
  worker: {
    name: "Majstor Edin",
    place: "Zenica",
    state: msg("otvoreno sada"),
    photo: "/preview/service.webp",
  },
  booking: { title: msg("Termin potvrđen"), when: msg("sutra 10:00") },
} as const;

/** One scene of the Ahi clip: its mark, a headline and one sentence under it. */
export type LandingClipScene = { pill: string; title: string; text: string };

/**
 * "Šta je AhiBizz?" and the Ahi clip under it (16 s, one of the page's four moving places). The
 * clip is a picture (aria-hidden); what it says is on the page as text as well. Ahi introduces
 * himself, the phone shows a made-up restaurant visible everywhere, a partnership and the map,
 * and the clip ends on its last card.
 */
export const landingAbout = {
  title: msg("Šta je AhiBizz?"),
  lead: msg(
    "Marketinška platforma isključivo za djelatnosti muslimana i muslimanki – praktičara – od vlasnika do kupca. Koristiti je može svako.",
  ),
  intro: {
    title: msg("Ja sam Ahi."),
    text: msg("AhiBizz isključivo promoviše djelatnosti muslimana i muslimanki, praktičara."),
  },
  scenes: [
    {
      pill: msg("Vidljiva svugdje"),
      title: msg("Tvoja djelatnost je vidljiva svugdje u svijetu."),
      text: msg("Ponuda, slike, radno vrijeme i Reels na jednom profilu."),
    },
    {
      pill: msg("Umreži se · Partnerstva"),
      title: msg("Umreži se i nađi partnere."),
      text: msg("Upoznaj druge vlasnike, dobavljače i saradnike."),
    },
    {
      pill: msg("Na mapi svijeta"),
      title: msg("Nađu te na mapi, bilo gdje u svijetu."),
      text: msg("U tvom gradu ili dok su na putu."),
    },
  ] satisfies LandingClipScene[],
  end: { title: msg("Od vlasnika do kupca."), text: msg("Vidimo se na AhiBizzu.") },
  phone: {
    business: "Restoran Sofra",
    line: msg("Restoran · Sarajevo"),
    open: msg("Otvoreno do 22:00"),
    message: msg("Poruka"),
    book: msg("Zakaži"),
    offer: msg("Ponuda"),
    offers: [
      { name: msg("Domaći doručak"), note: msg("Svaki dan od 8:00") },
      { name: msg("Ketering za skupove"), note: msg("Na upit") },
    ],
    network: msg("Umrežavanje"),
    networkLead: msg("Vlasnici s kojima radiš"),
    partner: "Majstor Edin",
    partnerLine: msg("Majstori · Zenica"),
    partners: msg("Partneri ste"),
    nearby: msg("Restorani u blizini"),
    nearbyLine: msg("Otvoreno · 450 m"),
    world: msg("Cijeli svijet"),
    cities: ["London", "Toronto", "Istanbul"],
  },
  origin: msg(
    "Ime dolazi od ahija – bratstava zanatlija i trgovaca koja su stoljećima čuvala pošten rad.",
  ),
} as const;

/**
 * "Od mesnice do hadža.": some of the main categories as a flowing index, named as in the
 * category tree of 0076. The categories live in the database; these names are text only, with
 * no links, while the app is closed.
 */
export const landingCategories = {
  title: msg("Od mesnice do hadža."),
  lead: msg("Ovdje su neke od glavnih kategorija."),
  label: msg("Neke od glavnih kategorija"),
  names: [
    { name: msg("Ljepota i njega") },
    { name: msg("Zdravstvo") },
    { name: msg("Ugostiteljski objekti") },
    { name: msg("Namirnice") },
    { name: msg("Mesnice") },
    { name: msg("Popravke i lične usluge") },
    { name: msg("Auto-moto servisi") },
    { name: msg("Smještaj") },
    { name: msg("IT i marketing") },
    { name: msg("Obrazovanje i djeca") },
    { name: msg("Poslovne usluge") },
    { name: msg("Islamske potrebe"), note: msg("hadž i umra · kurban · dženaza · knjižara") },
    { name: msg("Vjenčanja i događaji") },
    { name: msg("Poljoprivreda") },
    { name: msg("Turizam i putovanja") },
    { name: msg("Transport i logistika") },
    { name: msg("Sport i rekreacija") },
    { name: msg("Ljubimci i veterina") },
  ],
} as const;

/**
 * "Za sestre". The women-only mark works today: the owner sets it herself (SisterLedSetting)
 * and the administration can remove it. The benefits work today too: "Pogodnosti za sestre" is
 * a switch in the account's settings that shows the "Vodi sestra" filter, the "Samo žensko
 * osoblje" choice and "Ko ti može pisati" (migration 0066), so they no longer say "Uskoro".
 */
export const landingSisters = {
  title: msg("Za sestre."),
  lead: msg("Mjesto gdje sestre lako nađu jedna drugu – i kad traže uslugu, i kad vode posao."),
  womenOnly: {
    title: msg("Usluga samo za žene"),
    text: msg(
      "Vlasnica sama označi da njena usluga prima samo žene. Oznaka se vidi na profilu prije nego zakažeš; administracija je može ukloniti ako nije tačna.",
    ),
  },
  benefits: {
    title: msg("Pogodnosti za sestre"),
    text: msg(
      "Uključi ih u postavkama naloga: filter „Vodi sestra“ u pretrazi, termin kod žena iz osoblja i sama biraš ko ti može pisati.",
    ),
    action: msg("Uključi u postavkama"),
  },
  action: msg("Registruj se"),
  actionNote: msg("Nalog je isti za sve."),
} as const;

/**
 * Charging is not switched on; this stands wherever the drawing spoke of paying. The paid
 * membership is called "članarina" on every screen (the owner's decision of 2026-11-30: the
 * business is registered as an association); the names stay Basic, Startup, Business.
 */
export const chargingNotice = msg(
  "Naplata još nije uključena. Članarinu ti do tada uključuje administracija.",
);

/** Beside the charging notice: whatever membership an account holds, the app shows it too. */
export const membershipInApp = msg("Članarina se odmah vidi i u aplikaciji.");

/**
 * "Članarine": one column per membership of lib/packages.ts with its member card, Enterprise
 * beside them, the note under them and the back of the card. A membership never grants a mark
 * of verification or the Halal mark. Charging is off, so every column leads to registration.
 */
export const landingMemberships = {
  title: msg("Jedna članarina za sve tvoje djelatnosti."),
  perMonth: msg("mjesečno"),
  popular: msg("Preporučujemo"),
  messaging: msg("Poruke, termini i rezervacije"),
  action: msg("Registruj se"),
  note: msg(
    "Cijene su u konvertibilnim markama (KM), mjesečno. Članarina ne donosi oznaku provjere ni Halal oznaku.",
  ),
  back: {
    title: msg("Na poleđini je QR kod"),
    text: msg("Vodi do tvog profila na AhiBizzu. Ispred su ime, članarina, Član od i broj člana."),
  },
} as const;

/**
 * Where the QR code on the sample card's back leads. A fixed public address, never built from
 * the request (behind the ingress guard Next sees its own address differently).
 */
export const landingCardSampleUrl = "https://ahibizz.com/";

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
 * "AHI zajednica" on the landing page (web only): what is planned, with no fees, memberships
 * or financing named, and the ways to its page and to the ecosystem.
 */
export const landingCommunity = {
  title: msg("AHI zajednica"),
  text: msg(
    "Naša vizija: udruženje članova AhiBizza i zajedničko sjedište – mjesto gdje se upoznajemo, učimo i pokrećemo stvari zajedno. Otvaramo je kad bude spremna.",
  ),
  links: [
    { href: landingPaths.community, label: msg("Saznaj više o AHI zajednici") },
    { href: landingPaths.ecosystem, label: msg("AHI ekosistem") },
  ],
} as const;

/** The questions' heading, beside them. */
export const landingQuestionsIntro = {
  title: msg("Često pitate"),
  lead: msg("Nisi našao odgovor? Piši nam preko kontakt forme."),
  contact: msg("Kontakt"),
  contactHref: "/pomoc#kontakt",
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
    question: msg("Ko može objaviti djelatnost?"),
    answer: msg(
      "AhiBizz isključivo promoviše djelatnosti muslimana i muslimanki, praktičara. Administracija prije objave pregleda podatke o djelatnosti.",
    ),
  },
  {
    question: msg("Mogu li koristiti AhiBizz ako nemam djelatnost?"),
    answer: msg("Da. Pretraga, mapa, poruke, termini i rezervacije su za svakoga."),
  },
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
    answer: msg("Ne. Članarina ne daje nikakvu oznaku provjere ni Halal oznaku."),
  },
  {
    question: phoneAppQuestion,
    answer: msg(
      "Radimo na aplikacijama za Play Store i App Store. Do tada instaliraj AhiBizz iz preglednika: radi kao aplikacija, s početnog ekrana telefona ili računara.",
    ),
  },
];

/** The closing call, closed and open. */
export const landingClosing = {
  closedTitle: msg("Otvaramo uskoro."),
  openTitle: msg("Spreman? Uđi u AhiBizz."),
  openText: msg("Pretraga je otvorena svima. Za objavu djelatnosti treba nalog."),
  openSecond: msg("Napravi nalog"),
} as const;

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
 * The Enterprise offer as drawn on "Web početna" (2026-12-02): terms by agreement, what it
 * includes behind "Šta uključuje", a way to write to us and no checkout. Its frame is a
 * decoration of the profile, never a badge.
 */
export const landingEnterprise = {
  pill: msg("Za veće poslovanje"),
  price: msg("Po dogovoru"),
  text: msg("Za one koji vode više djelatnosti. Uslove dogovaramo zajedno."),
  action: msg("Javi nam se"),
  details: msg("Šta uključuje"),
  includesLead: msg("Sve iz Businessa, plus:"),
  includes: [
    msg("Djelatnosti bez ograničenja"),
    msg("Napredna analitika: konkurencija u gradu, mjesečni izvještaj i izvoz"),
    msg("Poseban okvir profilne slike"),
    msg("Profesionalno snimanje fotografija i videa za reels, npr. jednom mjesečno"),
    msg("Lični savjetnik i prioritetna podrška"),
  ],
  frameNote: msg("Okvir je ukras profila, nije oznaka provjere."),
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
 * "Ahi bot" (Uskoro): a made-up conversation about a small bakery and its estimate. Nothing of
 * it works yet, it names no way of financing and no investor, and the figures are an example
 * only: what the owner has and what is still missing to start.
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
      title: msg("Dobiješ okvirni proračun i biznis plan"),
      text: msg("Koliko imaš i koliko ti još treba za početak. Plan preuzmeš kao PDF."),
    },
  ],
  mockLabel: msg(
    "Primjer razgovora s Ahi botom i procjena: ukupno oko 38.000 KM, tvoja sredstva 35 posto, nedostaje 65 posto",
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
  ringLabel: msg("nedostaje"),
  own: msg("Tvoja sredstva"),
  needed: msg("Nedostaje"),
  noteLabel: msg("Napomena o procjeni"),
  note: msg(
    "Ovo je samo procjena, izračunata na osnovu podneblja i trenutnih cijena. Svaki uspjeh je od Allaha.",
  ),
  noteSmall: msg("Proračuni su okvirni i mijenjaju se s cijenama."),
  /** The example's figures in KM; the two shares are 35 and 65 per cent of the total. */
  sample: { total: 38_000, own: 13_300, needed: 24_700, ownShare: 35 },
} as const;
