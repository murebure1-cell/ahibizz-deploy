import { msg } from "./i18n/translate";
import { landingAnchors, landingSections } from "./landing";

/**
 * What three parts of the landing page say, as drawn on "Web početna" and approved by the owner
 * on 2026-12-02: "Šta sve možeš", "Zašto AhiBizz" and the five steps (the categories are in
 * lib/landing.ts). The texts are
 * Bosnian and are translated where they are shown. Names of made-up businesses and people stay as
 * written in every language. Prices and limits are not here: they come from lib/packages.ts.
 */

export type FeatureIcon =
  | "search"
  | "pin"
  | "store"
  | "clock"
  | "star"
  | "award"
  | "calendar"
  | "car"
  | "bed"
  | "message"
  | "users"
  | "play"
  | "bookmark"
  | "heart"
  | "bot"
  | "card"
  | "home";

export type FeatureItem = {
  icon: FeatureIcon;
  title: string;
  text: string;
  /** Only the "Zajednica" group links, and only within the page. */
  anchor?: string;
  /** Left out where AHI zajednica does not exist (the Play edition never shows the landing). */
  webOnly?: boolean;
};

/** "Šta sve možeš": four groups of what works, then what the community adds. */
export const landingFeatureGroups = {
  title: msg("Sve što ti treba, od pretrage do termina."),
  lead: msg(
    "Svaku djelatnost prije objave pregleda administracija. Ti samo nađeš, pitaš i zakažeš.",
  ),
  groups: [
    {
      title: msg("Pronađi"),
      text: msg("Po kategoriji, mjestu ili na mapi."),
      items: [
        { icon: "search", title: msg("Pretraga i filteri"), text: msg("Kategorija i mjesto.") },
        { icon: "pin", title: msg("Mapa"), text: msg("Pinovi i udaljenost od tebe.") },
        {
          icon: "store",
          title: msg("Profil djelatnosti"),
          text: msg("Ponuda, cijene, slike i radno vrijeme."),
        },
        { icon: "clock", title: msg("Otvoreno sada"), text: msg("Vidiš odmah ko radi.") },
        {
          icon: "star",
          title: msg("Ocjene i recenzije"),
          text: msg("Od gostiju koji su bili."),
        },
        { icon: "award", title: msg("Istaknute"), text: msg("Bira ih administracija.") },
      ],
    },
    {
      title: msg("Zakaži i rezerviši"),
      text: msg("Bez poziva i bez čekanja na odgovor."),
      items: [
        {
          icon: "calendar",
          title: msg("Termini"),
          text: msg("Slobodni termini i potvrda na email."),
        },
        { icon: "car", title: msg("Rent a car"), text: msg("Izabereš datume i vozilo.") },
        { icon: "bed", title: msg("Smještaj"), text: msg("Sobe i apartmani po noćenju.") },
      ],
    },
    {
      title: msg("Poveži se"),
      text: msg("Sa strankama, ali i s drugim vlasnicima."),
      /** Its marks carry the page's second colour, coral (owner, 2026-12-02). */
      warm: true,
      items: [
        { icon: "message", title: msg("Poruke"), text: msg("Između kupaca i djelatnosti.") },
        {
          icon: "users",
          title: msg("Partneri"),
          text: msg("Vlasnici se povezuju i rade zajedno."),
        },
        {
          icon: "play",
          title: msg("Reels"),
          text: msg("Kratki videi djelatnosti, s brojem pregleda."),
        },
        {
          icon: "bookmark",
          title: msg("Sačuvano i obavijesti"),
          text: msg("Ono što voliš i ono što je novo."),
        },
      ],
    },
    {
      title: msg("Zajednica"),
      text: msg("Više od imenika."),
      items: [
        {
          icon: "heart",
          title: msg("Za sestre"),
          text: msg("Usluge samo za žene."),
          anchor: landingAnchors.sisters,
        },
        {
          icon: "bot",
          title: msg("Ahi bot"),
          text: msg("Pomoć oko opisa i biznis plana."),
          anchor: landingAnchors.bot,
        },
        {
          icon: "card",
          title: msg("Članska kartica"),
          text: msg("S QR kodom do tvog profila."),
          anchor: landingSections.packages,
        },
        {
          icon: "home",
          title: msg("AHI zajednica"),
          text: msg("Udruženje i sjedište, u planu."),
          anchor: landingAnchors.community,
          webOnly: true,
        },
      ],
    },
  ] satisfies readonly {
    title: string;
    text: string;
    warm?: boolean;
    items: readonly FeatureItem[];
  }[],
} as const;

/**
 * The made-up profile in the phone beside the groups (desktop only). Prices are an example of
 * what a business lists itself; they are not AhiBizz prices.
 */
export const featuresPhone = {
  name: "Studio Lana",
  photo: "/preview/studio.webp",
  category: msg("Ljepota"),
  city: "Sarajevo",
  distanceKm: 0.8,
  open: msg("Otvoreno sada"),
  rating: 4.9,
  reviews: 88,
  message: msg("Poruka"),
  book: msg("Zakaži"),
  offerTitle: msg("Ponuda i cijene"),
  offers: [
    { name: msg("Šišanje i feniranje"), note: msg("Oko {count} minuta"), minutes: 45, price: 25 },
    { name: msg("Njega lica"), note: msg("Oko {count} minuta"), minutes: 60, price: 45 },
    { name: msg("Šminka za svečanost"), note: msg("Na termin"), price: 60 },
  ],
  hoursTitle: msg("Radno vrijeme"),
  hours: [
    { days: msg("Pon – Sub"), time: "9:00 – 19:00" },
    { days: msg("Nedjelja"), time: msg("Zatvoreno") },
  ],
} as const;

/**
 * "Zašto AhiBizz": the dark band with the slogan and the map of home and the diaspora. The two
 * slogan lines are the ones the brand already uses. AhiBizz promises no earnings, and the review
 * before publishing is of the business, never of anyone's faith.
 */
export const landingWhy = {
  slogan: [msg("Pronađimo jedne druge,"), msg("jačajmo jedne druge.")],
  points: [
    {
      title: msg("Znaš kome se obraćaš."),
      text: msg(
        "Svaku djelatnost prije objave pregleda administracija. Tako se zna ko stoji iza svakog profila.",
      ),
    },
    {
      title: msg("Kupuj od svojih, gdje god da si."),
      text: msg(
        "U svom gradu, na putu ili u dijaspori – nađeš djelatnosti naših ljudi na jednoj mapi.",
      ),
    },
    {
      title: msg("Vlasnici rastu zajedno."),
      text: msg("Upoznaj druge vlasnike, dobavljače i saradnike. Jedan drugom šaljemo stranke."),
    },
  ],
  small: msg("AhiBizz ne obećava zaradu. Pomaže da se nađemo."),
  /** Said for the globe (and the still map standing in for it): what it joins, in one sentence. */
  globeLabel: msg(
    "Globus: Bosna i Hercegovina povezana s Bečom, Berlinom, Stockholmom, Londonom, Istanbulom, Torontom i Chicagom",
  ),
  home: msg("Bosna i Hercegovina"),
  /** The still map shows Europe; the two cities across the ocean are named under it. */
  farCities: msg("+ Toronto, Chicago"),
} as const;

/**
 * "Kako funkcioniše": five steps beside a phone that shows each one. The phone is a picture with
 * made-up people (Amra, Restoran Sofra and the people who write to it); nothing in it works.
 * In step 3 the word Business is filled in as {business}, so it can stand in gold.
 */
export const landingSteps = {
  title: msg("Tvoja djelatnost u pet koraka."),
  stepLabel: msg("Korak {count}"),
  steps: [
    { title: msg("Napravi privatni nalog"), text: msg("Ime, email i lozinka ili Google nalog.") },
    { title: msg("Dodaj svoju djelatnost"), text: msg("Naziv, kategorija, opis i slike.") },
    {
      title: msg("Izaberi članarinu"),
      text: msg("Basic – prva godina besplatna, Startup ili {business}."),
    },
    {
      title: msg("Djelatnost je vidljiva"),
      text: msg("Nakon pregleda administracije kupci je nađu u pretrazi i na mapi."),
    },
    {
      title: msg("Razgovaraj sa strankama i partnerima"),
      text: msg("Poruke, upiti i termini, unutar AhiBizza."),
    },
  ],
  account: {
    initials: "AH",
    greeting: msg("Dobro došla, {name}."),
    firstName: "Amra",
    name: "Amra Hodžić",
    email: "amra@primjer.ba",
    lead: msg("Privatni nalog, samo za tebe."),
    nameLabel: msg("Ime"),
    emailLabel: msg("Email"),
    confirmLabel: msg("Potvrda emaila"),
    confirmed: msg("Potvrđen"),
    signInLabel: msg("Prijava"),
    signIn: msg("Email ili Google"),
    action: msg("Dodaj djelatnost"),
    note: msg("Djelatnost dodaješ kad želiš."),
  },
  business: {
    title: msg("Dodaj djelatnost"),
    nameLabel: msg("Naziv"),
    name: "Restoran Sofra",
    categoryLabel: msg("Kategorija"),
    category: msg("Restoran"),
    descriptionLabel: msg("Opis"),
    description: msg("Domaća jela, doručak i ketering. Baščaršija, Sarajevo."),
    photosLabel: msg("Slike"),
    photo: "/preview/cafe.webp",
    action: msg("Sačuvaj i nastavi"),
  },
  membership: {
    title: msg("Izaberi članarinu"),
    lead: msg("Članarinu možeš promijeniti kasnije."),
    /** {limit} is the business limit, {price} the monthly price, both from lib/packages.ts. */
    freeFirstYear: msg("{limit} · prva godina besplatna, zatim {price} mjesečno"),
    monthly: msg("{limit} · {price} mjesečno"),
    includedTitle: msg("U svakoj članarini"),
    included: [msg("Profil djelatnosti"), msg("Mjesto na mapi"), msg("Poruke, upiti i termini")],
    action: msg("Nastavi s Basic članarinom"),
  },
  visible: {
    title: msg("Djelatnost je vidljiva."),
    text: msg("Administracija je pregledala profil. Kupci te sada nađu u pretrazi i na mapi."),
    name: "Restoran Sofra",
    line: msg("Restoran · Sarajevo · otvoreno"),
  },
  messages: {
    title: msg("Poruke"),
    tabs: [msg("Stranke"), msg("Partneri")],
    customer: msg("Stranka"),
    partner: msg("Partner"),
    threads: [
      {
        name: "Emina K.",
        initials: "EK",
        role: "customer",
        text: msg("Može li ketering za 30 osoba?"),
        unread: true,
      },
      {
        name: "Majstor Edin",
        photo: "/preview/service.webp",
        role: "partner",
        text: msg("Sutra mjerim prostor za novu kuhinju."),
        unread: true,
      },
      {
        name: "Haris M.",
        initials: "HM",
        role: "customer",
        text: msg("Hvala, vidimo se u petak!"),
      },
      {
        name: "Apartmani Panonika",
        photo: "/preview/detail.webp",
        role: "partner",
        text: msg("Gosti pitaju za doručak, može li?"),
      },
    ] satisfies readonly {
      name: string;
      initials?: string;
      photo?: string;
      role: "customer" | "partner";
      text: string;
      unread?: boolean;
    }[],
    appointmentsTitle: msg("Termini"),
    appointment: { when: msg("Petak, 18:00"), who: msg("Haris M. · degustacija") },
    confirmed: msg("Potvrđeno"),
    toastTitle: msg("Novi upit"),
    toastText: msg("Emina: Može li ketering za 30 osoba?"),
  },
} as const;
