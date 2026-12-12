// Supplements ("dodaci") to the invented world of the trial app (docs/handover/PROBA.md, part 4).
// proba-data.mjs is the world as it was first seeded and is not changed any more: a database the
// trial already runs on was filled from it. What a later screen needs is added here, as one more
// entry of `dodaci` with a key of its own. scripts/proba-seed.mjs applies every entry once, to a
// new database right after the base and to a seeded one at the next start, and writes the key
// into its mark; an entry that is already in the mark is never applied again, so an entry is
// never edited after it went out, only followed by a new one.
// The same rules hold as in proba-data.mjs: nothing here is a real person or a real business,
// every address is on @proba.test, every phone number is made up and every business says in its
// description that it is an example. Vehicles carry the brand "Ostalo" so that no maker is named.

/** Closes every description, so nobody takes an invented business for a real one. */
const example = "Primjer: ova djelatnost je izmišljena za probu.";

const everyDay = [1, 2, 3, 4, 5, 6, 7];
/** Opening hours: the same window on the given weekdays (1 is Monday), closed on the others. */
function hours(from, until, days = [1, 2, 3, 4, 5, 6]) {
  return everyDay.map((weekday) => ({
    weekday,
    windows: days.includes(weekday) ? [{ startMinute: from * 60, endMinute: until * 60 }] : [],
  }));
}

/**
 * What the screens of the fifth version need (business profile, account and owner, search and
 * appointments): reviews with replies, full galleries, all amenities, more meat suppliers,
 * accommodation with units and stay requests, vehicle rental, more service appointments, a
 * verification request and a member whose profile is still empty.
 *
 * Sections, all optional, applied in this order:
 * - `accounts`: as in proba-data.mjs.
 * - `businesses`: as in proba-data.mjs.
 * - `gallery`: `[business, photos]`, added after the photos the business got from the base.
 * - `amenities`: `[business, all amenities]`; only while the business still has the seeded ones.
 * - `meat`: `[business, suppliers to add]`; only while the menu still has the seeded suppliers.
 * - `skills`: `[account, skills]`; only while the profile has none.
 * - `reviews`: by a member (`author`) or by a guest without an account (`guest`); `days` is how
 *   long ago; `reply` is the owner's answer; `proof` a photo the administration accepted.
 * - `staff`: `[business, [[name, title, woman]]]`.
 * - `bookings`: service appointments, as in proba-data.mjs; `staff` names who does the work.
 * - `stays`: units of one accommodation business and requests for them. `from` and `to` are days
 *   counted from the day of seeding; `steps` are the events in order (request, approve, decline,
 *   cancel, or block for days the owner closed himself).
 * - `rentals`: vehicles of one rental business and requests, with hours of the day.
 * - `supportRequests`: as in proba-data.mjs; `topic` is the help centre's kind of ticket.
 */
const v5Screens = {
  key: "v5-ekrani",

  accounts: {
    // A member who has just joined: nothing of her own yet, and "Dopuna profila" from the start.
    novi: { name: "Adnan Č.", email: "novi@proba.test", days: 1 },
  },

  businesses: [
    {
      key: "jablan",
      owner: "business",
      title: "Rent a car Jablan",
      category: "servisi-rent-a-car",
      city: "Mostar",
      address: "Bišće polje bb",
      lat: 43.3255,
      lng: 17.8105,
      phone: "+387 63 000 209",
      hours: hours(8, 18),
      amenities: ["parking", "card-payment", "wifi", "accessible"],
      logo: "logo-jablan",
      cover: "naslovna-jablan",
      gallery: ["vozilo-gradski", "vozilo-karavan", "vozilo-kombi"],
      days: 21,
      description:
        "Iznajmljujemo gradski auto, porodični karavan i kombi za devet putnika, na dan ili na sat. Vozilo preuzimaš na našem parkingu ili ga dovezemo na adresu u Mostaru. Svako vozilo predajemo oprano i s punim rezervoarom. Slike vozila su crteži.",
    },
  ].map((business) => ({ ...business, description: `${business.description}\n\n${example}` })),

  gallery: [
    [
      "lipa",
      [
        "galerija-restoran-paravan",
        "galerija-restoran-sto",
        "galerija-restoran-strop",
        "galerija-restoran-svjetla",
      ],
    ],
    [
      "dolina",
      [
        "galerija-boravak-sofa",
        "galerija-boravak-biljke",
        "galerija-boravak-prozor",
        "galerija-boravak-stolic",
        "galerija-enterijer-kuhinja",
      ],
    ],
    [
      "javor",
      ["galerija-enterijer-vaza", "galerija-enterijer-terasa", "galerija-enterijer-stepenice"],
    ],
  ],

  amenities: [
    ["lipa", ["wifi", "family", "card-payment", "accessible", "parking", "pets"]],
    ["dolina", ["wifi", "parking", "family", "pets", "card-payment", "accessible"]],
  ],

  meat: [
    [
      "lipa",
      [
        { kind: "Junetina", supplier: "Farma Zeleni Dol, Visoko (primjer)" },
        { kind: "Jagnjetina", supplier: "Gazdinstvo Pašnjak, Travnik (primjer)" },
        { kind: "Suho meso", supplier: "Mesnica Kamenica, Zenica" },
      ],
    ],
  ],

  skills: [
    ["clan", ["Kuhanje", "Organizacija događaja", "Engleski jezik"]],
    ["lejla", ["Crtanje nacrta", "3D modeliranje", "Fotografija"]],
    ["amar", ["Vožnja", "Logistika", "Automehanika"]],
    ["emina", ["Računovodstvo", "Planiranje putovanja"]],
    ["startup", ["Ugostiteljstvo", "Uređenje enterijera", "Vođenje tima"]],
    ["business", ["Upravljanje smještajem", "Prodaja", "Nabavka"]],
    ["inspektor", ["Kontrola kvaliteta", "Rad na terenu"]],
  ],

  reviews: [
    {
      business: "lipa",
      author: "basic",
      rating: 4,
      days: 6,
      body: "Dnevni meni je obilan i stiže brzo. Subotom je gužva, pa je bolje doći prije jedan sat.",
      reply: {
        days: 5,
        body: "Hvala, Senade. Subotom od sada primamo i rezervacije za ručak, javi se porukom.",
      },
    },
    {
      business: "lipa",
      author: "business",
      rating: 5,
      days: 11,
      body: "Doveli smo goste iz inostranstva i svi su tražili recept za zeljanicu. Usluga pažljiva, a račun bez iznenađenja.",
    },
    {
      business: "lipa",
      author: "opomene",
      rating: 3,
      days: 16,
      body: "Hrana je dobra, ali smo na sto čekali dvadesetak minuta iako smo imali rezervaciju.",
      reply: {
        days: 15,
        body: "Tarik, izvini zbog čekanja. Te večeri je veće društvo ostalo duže nego što je najavilo. Sljedeći put ti čuvamo sto uz prozor.",
      },
    },
    {
      business: "lipa",
      guest: { name: "Jasmin K.", email: "gost.jasmin@proba.test" },
      rating: 5,
      days: 2,
      body: "Tufahija kao iz djetinjstva. Dolazimo opet kad budemo u Sarajevu.",
    },
    {
      business: "lipa",
      guest: { name: "Azra T.", email: "gost.azra@proba.test" },
      rating: 4,
      days: 9,
      body: "Lijepa sala i ljubazna posluga. Pita je bila topla, a čorba malo preslana za moj ukus.",
      reply: { days: 8, body: "Hvala na iskrenoj ocjeni, Azra. Prenijeli smo kuhinji." },
    },
    {
      business: "lipa",
      guest: { name: "Edin P.", email: "gost.edin@proba.test" },
      rating: 1,
      days: 20,
      body: "Rezervisali smo sto za šest, a dočekao nas je sto za četiri. Otišli smo bez večere.",
      reply: {
        days: 19,
        body: "Edine, ovo se nije smjelo desiti i izvinjavamo se. Javi nam se porukom da ti nadoknadimo dolazak.",
      },
    },
    {
      business: "lipa",
      guest: { name: "Mirela H.", email: "gost.mirela@proba.test" },
      rating: 5,
      days: 27,
      body: "Bili smo s djecom i dobili smo visoku stolicu bez pitanja. Jelo dana je bila punjena paprika, odlična.",
    },
    {
      business: "dolina",
      author: "clan",
      rating: 5,
      days: 30,
      body: "Drugi put smo kod njih. Kuhinja ima sve što treba, a terasa je ujutro u hladu.",
    },
    {
      business: "dolina",
      author: "amar",
      rating: 4,
      days: 7,
      body: "Čisto i mirno, parking u dvorištu. Internet je bio spor navečer, ostalo bez zamjerke.",
      reply: {
        days: 6,
        body: "Amare, hvala. Ruter u tom apartmanu smo zamijenili prošle sedmice.",
      },
    },
    {
      business: "dolina",
      author: "startup",
      rating: 5,
      days: 13,
      body: "Smjestio sam goste restorana na dvije noći i svi su hvalili mir i čistoću.",
    },
    {
      business: "dolina",
      author: "basic",
      rating: 3,
      days: 18,
      body: "Apartman je lijep, ali se ključ preuzima na drugoj adresi, što nam nije bilo rečeno unaprijed.",
      reply: {
        days: 17,
        body: "Senade, u pravu si. Uputstvo za preuzimanje ključa sada šaljemo porukom čim potvrdimo boravak.",
      },
    },
    {
      business: "dolina",
      author: "opomene",
      rating: 5,
      days: 35,
      body: "Vikend s porodicom, djeca su se igrala u dvorištu. I pas je bio dobrodošao.",
    },
    {
      business: "dolina",
      guest: { name: "Lamija B.", email: "gost.lamija@proba.test" },
      rating: 5,
      days: 3,
      body: "Pogled na zelenilo i tišina kakvu u gradu rijetko nađeš. Domaćini su nas dočekali s kafom.",
      proof: "dokaz-posjeta",
    },
    {
      business: "dolina",
      guest: { name: "Vedad O.", email: "gost.vedad@proba.test" },
      rating: 4,
      days: 22,
      body: "Sve kao na fotografijama. Do Vrela Bosne smo pješačili dvadesetak minuta.",
    },
    {
      business: "dolina",
      guest: { name: "Nermina Č.", email: "gost.nermina@proba.test" },
      rating: 2,
      days: 25,
      body: "Grijanje se uključilo tek poslije našeg poziva, pa je prva noć bila hladna.",
      reply: {
        days: 24,
        body: "Nermina, žao nam je zbog prve noći. Grijanje sada palimo dan prije dolaska gostiju.",
      },
    },
    {
      business: "javor",
      author: "emina",
      rating: 4,
      days: 8,
      body: "Savjetovanje je bilo korisno, ali smo na nacrt čekali nekoliko dana duže od dogovora.",
      reply: {
        days: 7,
        body: "Emina, hvala na strpljenju. Rok za nacrt od sada potvrđujemo porukom odmah poslije savjetovanja.",
      },
    },
    {
      business: "javor",
      author: "lejla",
      rating: 5,
      days: 12,
      body: "Nacrt kuhinje u 3D mi je pomogao da odlučim gdje ide sudoper. Za ispit iz enterijera sam naučila više nego iz knjige.",
    },
    {
      business: "jablan",
      author: "lejla",
      rating: 5,
      days: 5,
      body: "Auto čist i s punim rezervoarom, preuzimanje je trajalo pet minuta.",
    },
    {
      business: "jablan",
      author: "emina",
      rating: 4,
      days: 10,
      body: "Dobili smo dječiju sjedalicu kako smo i tražili. Vraćanje vozila je moglo biti brže.",
      reply: {
        days: 9,
        body: "Emina, hvala. Za vraćanje vozila smo uveli pregled uz tebe, da ne čekaš na potvrdu.",
      },
    },
    {
      business: "jablan",
      guest: { name: "Dario M.", email: "gost.dario@proba.test" },
      rating: 5,
      days: 15,
      body: "Kombi za izlet s rodbinom, sve dogovoreno porukom za deset minuta.",
    },
  ],

  staff: [
    [
      "ruza",
      [
        ["Dženana", "Frizerka", true],
        ["Merima", "Kozmetičarka", true],
      ],
    ],
  ],

  // Every hour differs from the hours the base uses in the same business, so two appointments
  // never meet even when a Sunday moves a day (probaDay).
  bookings: [
    {
      business: "ruza",
      customer: "lejla",
      service: "Šišanje i feniranje",
      staff: "Dženana",
      day: 6,
      hour: 16,
      steps: [
        ["create", "requested"],
        ["approve", "confirmed"],
      ],
    },
    {
      business: "javor",
      customer: "clan",
      service: "Nacrt kuhinje u 3D",
      day: -5,
      hour: 15,
      steps: [
        ["create", "requested"],
        ["decline", "declined"],
      ],
    },
    {
      business: "dom",
      customer: "emina",
      service: "Mjerenje prostora u stanu",
      day: 4,
      hour: 10,
      steps: [
        ["create", "requested"],
        ["approve", "confirmed"],
      ],
    },
    {
      business: "dom",
      customer: "lejla",
      service: "Savjet za zavjese i tekstil",
      day: -8,
      hour: 12,
      steps: [
        ["create", "requested"],
        ["approve", "confirmed"],
        ["complete", "completed"],
      ],
    },
    {
      business: "most",
      customer: "amar",
      service: "Dijagnostika",
      day: -6,
      hour: 11,
      steps: [
        ["create", "requested"],
        ["approve", "confirmed"],
        ["complete", "completed"],
      ],
    },
    {
      business: "kombi",
      customer: "amar",
      service: "Prijevoz jednog komada namještaja",
      day: 7,
      hour: 13,
      steps: [["create", "requested"]],
    },
  ],

  stays: {
    business: "dolina",
    // `photos` are places in the business's gallery, as it stands after `gallery` above.
    units: [
      {
        key: "vrelo",
        name: "Apartman Vrelo",
        type: "apartment",
        beds: 4,
        price: 120,
        photos: [1, 6, 8],
        description:
          "Najveći apartman: dvije spavaće sobe, kuhinja i terasa prema dvorištu. Na spratu, bez lifta.",
      },
      {
        key: "igman",
        name: "Apartman Igman",
        type: "apartment",
        beds: 2,
        price: 80,
        photos: [4, 7],
        description:
          "Studio za dvoje s kuhinjom i balkonom. Mirna strana kuće, pogled na zelenilo.",
      },
      {
        key: "basta",
        name: "Apartman Bašta",
        type: "apartment",
        beds: 3,
        price: 95,
        photos: [3, 5, 2],
        description:
          "Prizemlje s izlazom u baštu, pogodno za porodicu s djetetom. Dječiji krevetac na zahtjev.",
      },
    ],
    bookings: [
      // Apartman Vrelo: a stay that is over, one going on today, a request, a confirmed stay
      // and days the owner closed.
      { unit: "vrelo", guest: "emina", from: -20, to: -17, steps: ["request", "approve"] },
      { unit: "vrelo", guest: "clan", from: -2, to: 2, steps: ["request", "approve"] },
      { unit: "vrelo", guest: "lejla", from: 5, to: 8, steps: ["request"] },
      { unit: "vrelo", guest: "amar", from: 12, to: 15, steps: ["request", "approve"] },
      { unit: "vrelo", from: 20, to: 23, steps: ["block"] },
      // Apartman Igman: over, waiting, declined and cancelled by the guest.
      { unit: "igman", guest: "amar", from: -9, to: -7, steps: ["request", "approve"] },
      { unit: "igman", guest: "emina", from: 1, to: 4, steps: ["request"] },
      { unit: "igman", guest: "clan", from: 9, to: 11, steps: ["request", "decline"] },
      { unit: "igman", guest: "lejla", from: 14, to: 16, steps: ["request", "approve", "cancel"] },
      // Apartman Bašta: over, an arrival today, waiting and confirmed.
      { unit: "basta", guest: "lejla", from: -14, to: -11, steps: ["request", "approve"] },
      { unit: "basta", guest: "amar", from: 0, to: 2, steps: ["request", "approve"] },
      { unit: "basta", guest: "clan", from: 3, to: 6, steps: ["request"] },
      { unit: "basta", guest: "emina", from: 7, to: 10, steps: ["request", "approve"] },
    ],
  },

  rentals: {
    business: "jablan",
    // `photo` is a place in the business's gallery; `unit` is what the price is for.
    vehicles: [
      {
        key: "gradski",
        name: "Gradski auto",
        brand: "Ostalo",
        model: "hatchback, pet vrata",
        year: 2022,
        seats: 5,
        fuel: "petrol",
        transmission: "manual",
        photo: 1,
        price: 60,
        unit: "day",
        description:
          "Mali auto za grad i kraće relacije. Klima, USB punjač i mjesto za dva kofera.",
      },
      {
        key: "karavan",
        name: "Porodični karavan",
        brand: "Ostalo",
        model: "karavan, automatik",
        year: 2023,
        seats: 5,
        fuel: "diesel",
        transmission: "automatic",
        photo: 2,
        price: 90,
        unit: "day",
        description:
          "Veliki prtljažnik i krovni nosači. Dječiju sjedalicu stavljamo na zahtjev, bez doplate.",
      },
      {
        key: "kombi",
        name: "Kombi za devet putnika",
        brand: "Ostalo",
        model: "putnički kombi",
        year: 2021,
        seats: 9,
        fuel: "diesel",
        transmission: "manual",
        photo: 3,
        price: 25,
        unit: "hour",
        description:
          "Za izlete, svadbe i prijevoz ekipe. Vozi se s B kategorijom, iznajmljuje se na sat.",
      },
    ],
    // `from` and `to` are `[day from the day of seeding, hour of the day]`.
    bookings: [
      // Gradski auto: a rental that is over, a confirmed one and days the owner closed.
      {
        vehicle: "gradski",
        guest: "emina",
        from: [-12, 9],
        to: [-9, 9],
        steps: ["request", "approve"],
      },
      {
        vehicle: "gradski",
        guest: "lejla",
        from: [1, 10],
        to: [3, 10],
        steps: ["request", "approve"],
      },
      { vehicle: "gradski", from: [10, 8], to: [12, 8], steps: ["block"] },
      // Porodični karavan: declined, on the road today and waiting.
      {
        vehicle: "karavan",
        guest: "amar",
        from: [-6, 9],
        to: [-4, 9],
        steps: ["request", "decline"],
      },
      {
        vehicle: "karavan",
        guest: "emina",
        from: [-1, 9],
        to: [1, 9],
        steps: ["request", "approve"],
      },
      { vehicle: "karavan", guest: "clan", from: [3, 9], to: [6, 9], steps: ["request"] },
      // Kombi, by the hour: waiting, and one the guest cancelled.
      { vehicle: "kombi", guest: "amar", from: [2, 9], to: [2, 13], steps: ["request"] },
      {
        vehicle: "kombi",
        guest: "clan",
        from: [8, 8],
        to: [8, 12],
        steps: ["request", "approve", "cancel"],
      },
    ],
  },

  supportRequests: [
    {
      key: "verifikacija",
      actor: "amar",
      subject: "help",
      topic: "verifikacija",
      details: "Molim provjeru profila. Dostupan sam za poziv radnim danima poslije 16 sati.",
      hours: 11,
    },
  ],
};

/**
 * The five functions built after the first supplement went out: the order of a gallery, the
 * number of guests and the rules of an accommodation, a picture in a message with "Pročitano",
 * news in the app. Every text a person reads here that describes something invented starts
 * with "Primjer".
 *
 * Sections beside the ones above:
 * - `galleryOrder`: `[business, places of its gallery in the order they are shown]`; only while
 *   the business has no order of its own.
 * - `stayRules`: for one accommodation business, the most guests of a unit (`[unit, number]`,
 *   only while the unit has none) and its house rules with the cancellation rule.
 * - `stays.series`: a name that keeps the stays of this supplement apart from earlier ones;
 *   a stay may carry `adults`, `children` and the cancellation rule it was sent under.
 * - `threads`: as in proba-data.mjs; a message may be `[sender, text, { photo, small }]`, and
 *   `read: true` says both sides have read the conversation to its end.
 * - `news`: published news of the app, with translations by language.
 * - `rulesConsent`: accounts whose acceptance of the community rules in force is recorded.
 */
const cancelNote = "Primjer: ako ti se plan promijeni, javi nam se porukom što prije.";
const newFunctions = {
  key: "nove-funkcije",

  // Registration now records the acceptance at once, so the two who registered and still wait
  // (for their e-mail, for the administration) have it too. The pre-registered person has not
  // registered yet and has none.
  rulesConsent: ["nepotvrden", "ceka"],

  // Restoran Lipa has seven photos in its gallery; the owner put the hall and the tables first.
  galleryOrder: [["lipa", [5, 1, 2, 6, 3, 4, 7]]],

  stayRules: {
    business: "dolina",
    // Apartman Bašta stays without a number, so both cases are seen.
    maxGuests: [
      ["vrelo", 4],
      ["igman", 2],
    ],
    rules: {
      cancelDays: 3,
      cancelNote,
      checkInFrom: "14:00",
      checkOutUntil: "10:00",
      smoking: "outside",
      pets: "ask",
      gatherings: "forbidden",
      quietFrom: "22:00",
      quietUntil: "07:00",
      extra:
        "Primjer: obuća ostaje u hodniku.\nKljuč se pri odlasku ostavlja u sandučiću kod ulaza.",
    },
  },

  stays: {
    business: "dolina",
    series: "nove-funkcije",
    units: [],
    bookings: [
      // A request that says who is coming and keeps the rule it was sent under.
      {
        unit: "vrelo",
        guest: "emina",
        from: 27,
        to: 30,
        steps: ["request"],
        adults: 2,
        children: 1,
        cancelDays: 3,
        cancelNote,
      },
    ],
  },

  threads: [
    {
      business: "dolina",
      from: "clan",
      read: true,
      messages: [
        ["clan", "Selam! Može li se auto ostaviti u dvorištu i poslije odjave, do podne?"],
        [
          "business",
          "Ve alejkumu selam! Može, mjesto je slobodno do 14 sati. Ovako izgleda dnevni boravak u Apartmanu Vrelo.",
          { photo: "galerija-boravak-sofa", small: "poruka-boravak-mala" },
        ],
        ["clan", "Odlično, hvala. Vidimo se!"],
      ],
    },
  ],

  news: [
    {
      key: "karta",
      title: "Primjer: nova karta djelatnosti",
      body: "Primjer: karta sada pokazuje djelatnosti u tvojoj blizini. Otvori je i pogledaj šta je novo oko tebe.",
      button: { label: "Otvori kartu", target: "/mapa" },
      translations: {
        en: {
          title: "Example: the new map of businesses",
          body: "Example: the map now shows the businesses near you. Open it and see what is new around you.",
          button: "Open the map",
        },
      },
    },
  ],
};

/** Every supplement, oldest first. A new one goes to the end and gets a key of its own. */
export const dodaci = [v5Screens, newFunctions];
