// The invented world of the trial app (docs/handover/PROBA.md), read by scripts/proba-seed.mjs.
// Nothing here is a real person or a real business: every account lives on @proba.test, every
// phone number is a made-up one and every business says in its description that it is an example.
// The texts are in Bosnian because that is what the owner reads on the screens.

/** Closes every description, so nobody takes an invented business for a real one. */
const example = "Primjer: ova djelatnost je izmišljena za probu.";

/**
 * The accounts. `password: false` is the pre-registered person, who has none, as on the live app.
 * `state` is what the administration sees in Članovi; the default is an active member.
 */
export const accounts = {
  admin: { name: "AhiBizz administracija", email: "admin@proba.test", state: "administration" },
  inspektor: { name: "Nedim Š.", email: "inspektor@proba.test", days: 70 },
  clan: { name: "Amra H.", email: "clan@proba.test", days: 64 },
  lejla: { name: "Lejla M.", email: "lejla@proba.test", days: 51 },
  amar: { name: "Amar D.", email: "amar@proba.test", days: 47 },
  emina: { name: "Emina S.", email: "emina@proba.test", days: 33 },
  basic: { name: "Senad B.", email: "basic@proba.test", days: 58 },
  startup: { name: "Haris M.", email: "startup@proba.test", days: 75, package: "startup" },
  business: { name: "Selma K.", email: "business@proba.test", days: 72, package: "business" },
  opomene: { name: "Tarik V.", email: "opomene@proba.test", days: 68, package: "business" },
  nepotvrden: { name: "Dino R.", email: "nepotvrden@proba.test", days: 2, state: "unverified" },
  ceka: { name: "Ilma T.", email: "ceka@proba.test", days: 1, state: "pending" },
  suspendovan: { name: "Kenan Z.", email: "suspendovan@proba.test", days: 40, state: "suspended" },
  pretprijava: { name: "Mirza P.", email: "pretprijava@proba.test", days: 6, password: false },
};

/** The cities the inspector covers. */
export const inspectorAreas = ["Sarajevo", "Zenica", "Tuzla"];

export const suspensionReason =
  "Nalog je slao iste reklamne poruke većem broju članova i nakon upozorenja administracije.";

/** `[account, city, about, work status]` of the public personal profiles. */
export const profiles = [
  ["clan", "Sarajevo", "Volim domaću kuhinju i dobre majstore u komšiluku.", "employed"],
  ["lejla", "Tuzla", "Studentica arhitekture, tražim ideje za uređenje malih stanova.", "student"],
  ["amar", "Mostar", "Vozim često po Hercegovini i pamtim dobre servise.", "self_employed"],
  ["emina", "Sarajevo", "Mama dvoje djece, biram mjesta gdje je porodica dobrodošla.", "employed"],
  ["startup", "Sarajevo", "Vodim restoran, studio za uređenje stanova i salon.", "business_owner"],
  ["business", "Sarajevo", "Vodim nekoliko djelatnosti u Sarajevu.", "business_owner"],
  ["inspektor", "Sarajevo", "Pomažem zajednici kao inspektor.", "open_to_collaboration"],
];

/**
 * Main categories and subcategories the live database has from before migration 0076 (the owner
 * made them in the app, so no migration creates them). The slugs are the ones 0076 looks for;
 * the names are ours. The seed adds them and runs 0076 again, which then fills them in.
 */
export const liveMainCategories = [
  ["ugostiteljski-objekti", "Ugostiteljski objekti"],
  ["ljepota-i-zdravlje", "Ljepota i njega"],
  ["servisi", "Servisi"],
  ["sve-za-dom", "Sve za dom"],
  ["proizvodnja-i-trgovina", "Proizvodnja i trgovina"],
];
export const liveSubcategories = [
  ["ugostiteljski-objekti", "restoran", "Restoran"],
  ["ugostiteljski-objekti", "fast-food", "Fast food"],
  ["ugostiteljski-objekti", "kafeterija", "Kafeterija"],
  ["ugostiteljski-objekti", "mlijecni-restoran", "Mliječni restoran"],
  ["ugostiteljski-objekti", "pekara", "Pekara"],
  ["ugostiteljski-objekti", "pizzeria", "Pizzeria"],
  ["ugostiteljski-objekti", "slasticarna", "Slastičarna"],
  ["ljepota-i-zdravlje", "frizerski-salon", "Frizerski salon"],
  ["ljepota-i-zdravlje", "hidzama", "Hidžama"],
  ["ljepota-i-zdravlje", "masaza", "Masaža"],
  ["servisi", "automehanicar", "Automehaničar"],
  ["servisi", "autoelektricar", "Autoelektričar"],
  ["servisi", "rent-a-car", "Rent a car"],
  ["servisi", "vodoinstalater", "Vodoinstalater"],
  ["servisi", "grijanje-klimatizacija-i-instalacije", "Grijanje, klimatizacija i instalacije"],
  ["servisi", "keramicar", "Keramičar"],
  ["servisi", "moler", "Moler"],
  ["servisi", "zidar", "Zidar"],
  ["servisi", "gradjevinske-usluge", "Građevinske usluge"],
  ["servisi", "arhitektura-i-projektovanje", "Arhitektura i projektovanje"],
  ["sve-za-dom", "metalni-proizvodi-i-dekoracije", "Metalni proizvodi i dekoracije"],
  ["sve-za-dom", "pvc-i-alu-stolarija", "PVC i ALU stolarija"],
  ["sve-za-dom", "plocasti-namjestaj", "Pločasti namještaj"],
  ["sve-za-dom", "tapacirani-namjestaj", "Tapacirani namještaj"],
  ["sve-za-dom", "tepisi", "Tepisi"],
  ["proizvodnja-i-trgovina", "ambalaza", "Ambalaža"],
  ["proizvodnja-i-trgovina", "elektronika-i-kucanski-aparati", "Elektronika i kućanski aparati"],
  ["proizvodnja-i-trgovina", "odjeca-i-tekstil", "Odjeća i tekstil"],
  ["proizvodnja-i-trgovina", "poslovna-oprema-i-veleprodaja", "Poslovna oprema i veleprodaja"],
  ["proizvodnja-i-trgovina", "prehrambeni-proizvodi", "Prehrambeni proizvodi"],
  ["servisi", "it-i-digitalne-usluge", "IT i digitalne usluge"],
  ["servisi", "marketing-i-poslovno-savjetovanje", "Marketing i poslovno savjetovanje"],
  ["servisi", "transport-i-selidbe", "Transport i selidbe"],
  ["servisi", "ciscenje-i-odrzavanje", "Čišćenje i održavanje"],
];
/** The one live subcategory that rents vehicles. */
export const vehicleRentalSlug = "servisi-rent-a-car";

const everyDay = [1, 2, 3, 4, 5, 6, 7];
/** Opening hours: the same window on the given weekdays (1 is Monday), closed on the others. */
function hours(from, until, days = [1, 2, 3, 4, 5, 6]) {
  return everyDay.map((weekday) => ({
    weekday,
    windows: days.includes(weekday) ? [{ startMinute: from * 60, endMinute: until * 60 }] : [],
  }));
}

/**
 * The businesses. `category` is a category slug; `days` is how long ago it was made; `services`
 * are `[name, minutes, price in KM]` and switch booking on. `status` defaults to published.
 * `revision` is a change that waits for the administration; `proposal` a photo that waits;
 * `noPoint` leaves the map point out; `verified` is the administration's decision alone and
 * follows no membership, credit or placement.
 */
export const businesses = [
  {
    key: "lipa",
    owner: "startup",
    title: "Restoran Lipa",
    category: "ugostiteljski-objekti-restoran",
    city: "Sarajevo",
    address: "Ćurčiluk veliki 3, Baščaršija",
    lat: 43.8597,
    lng: 18.4313,
    phone: "+387 61 000 103",
    hours: hours(11, 23, everyDay),
    amenities: ["wifi", "family", "card-payment", "accessible"],
    logo: "logo-lipa",
    cover: "naslovna-restoran",
    gallery: ["galerija-restoran-sala", "galerija-restoran-stolovi", "galerija-restoran-lampe"],
    verified: true,
    days: 60,
    description:
      "Domaća kuhinja i dnevni meni od ponedjeljka do petka. Sto za veće društvo dogovori porukom. Svaki dan pečemo hljeb i pite, a vikendom spremamo i jela ispod sača po narudžbi.",
  },
  {
    key: "javor",
    owner: "startup",
    title: "Studio Javor",
    category: "sve-za-dom-plocasti-namjestaj",
    city: "Sarajevo",
    address: "Zagrebačka 12, Grbavica",
    lat: 43.8524,
    lng: 18.3974,
    phone: "+387 61 000 101",
    hours: hours(9, 18),
    amenities: ["parking", "card-payment"],
    logo: "logo-javor",
    cover: "naslovna-javor",
    gallery: [
      "galerija-enterijer",
      "galerija-enterijer-sto",
      "galerija-enterijer-kuhinja",
      "galerija-enterijer-dnevna",
    ],
    days: 57,
    description:
      "Uređujemo stanove i kuće od prvog crteža do zadnje police. Dođi na savjetovanje u studio, ponesi tlocrt i fotografije prostora. Radimo kuhinje, dnevne boravke i dječije sobe, a materijale biramo zajedno s tobom.",
    services: [
      ["Savjetovanje u studiju", 45, 0],
      ["Odabir materijala i boja", 60, 30],
      ["Nacrt kuhinje u 3D", 90, 80],
    ],
  },
  {
    key: "ruza",
    owner: "startup",
    title: "Salon Ruža",
    category: "ljepota-i-zdravlje-frizerski-salon",
    city: "Sarajevo",
    address: "Ciglane 5",
    lat: 43.8664,
    lng: 18.4062,
    phone: "+387 61 000 109",
    hours: hours(9, 20),
    amenities: ["wifi", "accessible"],
    womenOnly: true,
    days: 54,
    description:
      "Frizerski salon i njega lica u mirnom prostoru na Ciglanama. Termine biramo tako da ne čekaš. Koristimo preparate bez jakih mirisa, a za mladenke se javi sedmicu ranije.",
    services: [
      ["Šišanje i feniranje", 45, 25],
      ["Manikir", 60, 30],
      ["Njega lica", 60, 50],
    ],
  },
  {
    key: "kombi",
    owner: "business",
    title: "Selidbe Brzi Kombi",
    category: "servisi-transport-i-selidbe",
    city: "Sarajevo",
    address: "Zmaja od Bosne 40, Novo Sarajevo",
    lat: 43.8556,
    lng: 18.3889,
    phone: "+387 61 000 102",
    hours: hours(8, 17),
    amenities: ["card-payment"],
    logo: "logo-kombi",
    cover: "naslovna-kombi",
    gallery: ["galerija-selidba-kutija"],
    days: 52,
    description:
      "Selimo stanove, kancelarije i pojedinačne komade namještaja po Sarajevu i okolini. Prije selidbe dolazimo na procjenu. Kutije i zaštitnu foliju dovozimo dan ranije, a namještaj rastavljamo i sklapamo na novoj adresi.",
    services: [
      ["Procjena selidbe u stanu", 30, 0],
      ["Prijevoz jednog komada namještaja", 60, 40],
      ["Selidba garsonjere", 180, 150],
    ],
  },
  {
    key: "most",
    owner: "business",
    title: "Autoservis Most",
    category: "servisi-automehanicar",
    city: "Sarajevo",
    address: "Bravadžiluk bb, Stup",
    lat: 43.8442,
    lng: 18.3349,
    phone: "+387 61 000 104",
    hours: hours(8, 16),
    amenities: ["parking", "wifi"],
    days: 49,
    description:
      "Mali servis, gume i dijagnostika za sve marke. Dok čekaš, kafa je na nama. Gume čuvamo preko sezone, a za veći kvar prvo pošaljemo procjenu cijene pa tek onda radimo.",
    revision: {
      description:
        "Mali i veliki servis, gume i dijagnostika za sve marke. Od ovog mjeseca radimo i subotom do 13 sati. Gume čuvamo preko sezone, a za veći kvar prvo pošaljemo procjenu cijene pa tek onda radimo.",
      contactPhone: "+387 61 000 114",
    },
    services: [
      ["Zamjena guma", 30, 20],
      ["Mali servis", 60, 60],
      ["Dijagnostika", 30, 30],
    ],
  },
  {
    key: "dolina",
    owner: "business",
    title: "Apartmani Dolina",
    category: "smjestaj",
    city: "Sarajevo",
    address: "Vrelo Bosne 7, Ilidža",
    lat: 43.8186,
    lng: 18.2689,
    phone: "+387 61 000 105",
    hours: hours(8, 22, everyDay),
    amenities: ["wifi", "parking", "family", "pets"],
    logo: "logo-dolina",
    cover: "naslovna-dolina",
    gallery: ["galerija-boravak", "galerija-boravak-zid", "galerija-boravak-fotelje"],
    verified: true,
    days: 46,
    description:
      "Tri apartmana blizu Vrela Bosne, parking u dvorištu. Za datume nam piši porukom. Svaki apartman ima kuhinju i terasu, a do tramvaja se pješači desetak minuta.",
  },
  {
    key: "sedef",
    owner: "business",
    title: "Bistro Sedef",
    category: "ugostiteljski-objekti-restoran",
    city: "Sarajevo",
    address: "Zmaja od Bosne 8, Marijin Dvor",
    lat: 43.8569,
    lng: 18.4108,
    phone: "+387 61 000 106",
    hours: hours(8, 22, everyDay),
    amenities: ["wifi", "card-payment"],
    logo: "logo-sedef",
    cover: "naslovna-lampe",
    gallery: ["galerija-restoran-lampe", "galerija-restoran-stolovi"],
    days: 43,
    description:
      "Doručak, ručak i kolači iz naše pećnice. Sto za veće društvo rezerviši porukom dan ranije. Kafu pržimo sami, a kolače spremamo svako jutro prije otvaranja.",
  },
  {
    key: "dom",
    owner: "business",
    title: "Dom i stil",
    category: "sve-za-dom-tapacirani-namjestaj",
    city: "Sarajevo",
    address: "Butmirska cesta 14, Ilidža",
    lat: 43.8268,
    lng: 18.3101,
    phone: "+387 61 000 108",
    hours: hours(9, 19),
    amenities: ["parking", "card-payment"],
    logo: "logo-dom",
    cover: "naslovna-dom",
    gallery: ["galerija-boravak-sofa", "galerija-boravak-fotelje", "galerija-boravak-zid"],
    proposal: { slot: 4, photo: "galerija-boravak" },
    days: 40,
    description:
      "Namještaj, tekstil i dekoracije za dom. Dolazimo izmjeriti prostor i predložimo raspored. Zavjese šijemo po mjeri, a za veće narudžbe pravimo plan rasporeda namještaja.",
    services: [
      ["Mjerenje prostora u stanu", 45, 0],
      ["Savjet za zavjese i tekstil", 30, 20],
      ["Plan rasporeda namještaja", 60, 40],
    ],
  },
  {
    key: "lastavica",
    owner: "business",
    title: "Aščinica Lastavica",
    category: "ugostiteljski-objekti-ascinica",
    city: "Sarajevo",
    address: "Bjelave 21",
    lat: 43.8651,
    lng: 18.4189,
    phone: "+387 61 000 107",
    hours: hours(10, 22, everyDay),
    amenities: ["family", "accessible"],
    days: 37,
    description:
      "Aščinica s domaćim kuhanim jelima i baštom ispod lipa. Za proslave i veće stolove javi se porukom. Petkom i subotom kuhamo i jela po narudžbi koja nisu na dnevnoj ponudi.",
  },
  {
    key: "behar",
    owner: "business",
    title: "Cvjećara Behar",
    category: "vjencanja-i-dogadjaji-dekoracija",
    city: "Sarajevo",
    address: "Ferhadija 9",
    phone: "+387 61 000 110",
    hours: hours(8, 20),
    amenities: [],
    status: "draft",
    days: 5,
    description:
      "Buketi, aranžmani i dekoracija za vjenčanja i proslave. Profil još nije dovršen: nedostaju fotografije i tačka na mapi.",
  },
  {
    key: "slasticarna",
    owner: "business",
    title: "Slastičarna Sedef",
    category: "ugostiteljski-objekti-slasticarna",
    city: "Sarajevo",
    address: "Titova 44",
    lat: 43.8585,
    lng: 18.4216,
    phone: "+387 61 000 111",
    hours: hours(9, 21, everyDay),
    amenities: ["card-payment"],
    status: "archived",
    days: 66,
    description:
      "Kolači i torte po narudžbi. Slastičarna je zatvorena, a kolači se sada prave u Bistrou Sedef.",
  },
  {
    key: "mesnica",
    owner: "opomene",
    title: "Mesnica Kamenica",
    category: "mesnice",
    city: "Zenica",
    address: "Bulevar Kralja Tvrtka I 22",
    lat: 44.2017,
    lng: 17.9078,
    phone: "+387 62 000 201",
    hours: hours(7, 19),
    amenities: ["card-payment", "parking"],
    days: 55,
    description:
      "Svježe meso od domaćih uzgajivača, suho meso i kobasice iz naše pušnice. Narudžbe za veće količine primamo porukom dan ranije.",
  },
  {
    key: "bistrik",
    owner: "opomene",
    title: "Instalacije Bistrik",
    category: "servisi-vodoinstalater",
    city: "Tuzla",
    address: "Turalibegova 9",
    lat: 44.5384,
    lng: 18.6739,
    phone: "+387 62 000 202",
    hours: hours(7, 16),
    amenities: [],
    days: 53,
    description:
      "Vodoinstalaterski radovi u stanovima i kućama: popravke, zamjena bojlera i nove instalacije. Za hitne kvarove dolazimo isti dan, a za veće radove prvo pošaljemo ponudu.",
    services: [
      ["Izlazak na teren i procjena", 30, 20],
      ["Zamjena bojlera", 120, 60],
    ],
  },
  {
    key: "kotac",
    owner: "opomene",
    title: "Vulkanizer Kotač",
    category: "auto-moto-servisi-vulkanizer",
    city: "Tuzla",
    address: "Bosne Srebrene 54",
    lat: 44.5272,
    lng: 18.6551,
    phone: "+387 62 000 205",
    hours: hours(8, 18),
    amenities: ["parking"],
    days: 50,
    description:
      "Zamjena i balansiranje guma, popravka probušenih guma i čuvanje guma preko sezone. U sezoni zakaži termin da ne čekaš u redu.",
    services: [["Zamjena i balansiranje", 30, 25]],
  },
  {
    key: "kist",
    owner: "opomene",
    title: "Moleraj Kist",
    category: "servisi-moler",
    city: "Zenica",
    address: "Školska 3",
    lat: 44.2034,
    lng: 17.9112,
    phone: "+387 62 000 206",
    hours: hours(7, 17),
    amenities: [],
    days: 48,
    description:
      "Krečenje stanova i kuća, gletovanje i dekorativne tehnike. Dolazimo izmjeriti prostor i ostavimo pisanu ponudu, a namještaj zaštitimo folijom prije početka.",
  },
  {
    key: "zrno",
    owner: "opomene",
    title: "Pekara Zrno",
    category: "ugostiteljski-objekti-pekara",
    city: "Bihać",
    address: "Bosanska 31",
    noPoint: true,
    phone: "+387 37 000 204",
    hours: hours(6, 21, everyDay),
    amenities: ["card-payment"],
    days: 44,
    description:
      "Hljeb, somuni i pite iz krušne peći od ranog jutra. Kolače i pite za proslave naruči porukom dva dana ranije.",
  },
  {
    key: "zumbul",
    owner: "opomene",
    title: "Kafeterija Zumbul",
    category: "ugostiteljski-objekti-kafeterija",
    city: "Mostar",
    address: "Rade Bitange 11",
    lat: 43.3397,
    lng: 17.8143,
    phone: "+387 63 000 207",
    hours: hours(7, 23, everyDay),
    amenities: ["wifi"],
    status: "pending",
    days: 1,
    description: "Kafa, čajevi i domaći kolači uz pogled na Neretvu.",
  },
  {
    key: "brk",
    owner: "basic",
    title: "Berbernica Brk",
    category: "ljepota-i-zdravlje-berberin",
    city: "Mostar",
    address: "Ulica Maršala Tita 120",
    lat: 43.3438,
    lng: 17.8078,
    phone: "+387 63 000 203",
    hours: hours(9, 20),
    amenities: ["wifi", "card-payment"],
    days: 45,
    description:
      "Klasično šišanje, brijanje britvom i njega brade. Termin zakaži unaprijed, a subotom primamo i bez najave dok ima mjesta.",
    services: [
      ["Šišanje", 30, 15],
      ["Brijanje britvom", 30, 12],
      ["Šišanje i brada", 45, 22],
    ],
  },
  {
    key: "hrast",
    owner: "pretprijava",
    title: "Stolarija Hrast",
    category: "sve-za-dom-plocasti-namjestaj",
    city: "Zenica",
    address: "Crkvice 18",
    lat: 44.2127,
    lng: 17.9003,
    phone: "+387 62 000 208",
    hours: hours(8, 16),
    amenities: ["parking"],
    cover: "naslovna-stolarija",
    days: 6,
    description:
      "Kuhinje, ormari i police po mjeri od domaćeg drveta. Dolazimo na mjerenje i ostavimo nacrt s cijenom.",
  },
].map((business) => ({ ...business, description: `${business.description}\n\n${example}` }));

/** The restaurant's menu and the origin of its meat, as its owner states them. */
export const menu = {
  business: "lipa",
  items: [
    ["Begova čorba", 600],
    ["Bosanski lonac", 1200],
    ["Teletina ispod sača", 2200],
    ["Punjene paprike", 1100],
    ["Pita zeljanica", 500],
    ["Burek", 600],
    ["Tufahija", 450],
    ["Domaći sok od zove", 300],
    ["Jelo dana", null],
  ].map(([name, priceCents]) => ({ name, priceCents })),
  meat: [
    { kind: "Teletina", supplier: "Mesnica Kamenica, Zenica" },
    { kind: "Piletina", supplier: "Mesnica Kamenica, Zenica" },
  ],
};

/** `[business, author, rating, text]`; nobody reviews her own business. */
export const reviews = [
  [
    "lipa",
    "clan",
    5,
    "Begova čorba i pita kao kod nane. Osoblje ljubazno, a dnevni meni je obilan.",
  ],
  [
    "lipa",
    "lejla",
    5,
    "Bili smo društvo od deset ljudi, sto su spremili tačno na vrijeme. Preporuke za sač.",
  ],
  ["lipa", "amar", 2, "Čekali smo dugo i jelo je stiglo hladno. Ne bih se vraćao."],
  [
    "lipa",
    "emina",
    5,
    "Hljeb iz njihove peći je razlog zašto se vraćam. Čisto, toplo i domaćinski.",
  ],
  [
    "javor",
    "clan",
    5,
    "Uredili su nam kuhinju za tri sedmice. Nacrt u 3D je pomogao da vidimo sve prije kupovine.",
  ],
  ["javor", "amar", 5, "Strpljivi su i pametno predlažu materijale koji odgovaraju budžetu."],
  [
    "ruza",
    "clan",
    5,
    "Najmirniji salon u gradu. Termin poštuju u minutu i preparati zaista nemaju jak miris.",
  ],
  [
    "ruza",
    "emina",
    4,
    "Lijepo šišanje i feniranje, a manikir je trajao duže nego što sam očekivala.",
  ],
  [
    "kombi",
    "lejla",
    5,
    "Preselili su nam stan za jedno prije podne. Ništa nije oštećeno, kutije su došle dan ranije.",
  ],
  ["kombi", "clan", 5, "Tačni, pažljivi i cijena je bila ista kao u procjeni. Zvat ćemo ih opet."],
  [
    "most",
    "clan",
    4,
    "Mali servis urađen brzo i pošteno. Prije većeg kvara su poslali procjenu cijene porukom.",
  ],
  [
    "most",
    "amar",
    5,
    "Gume čuvaju preko sezone i zamjena traje pola sata. Kafa dok čekaš je lijep detalj.",
  ],
  [
    "dolina",
    "emina",
    5,
    "Apartman čist i prostran, terasa s pogledom na zelenilo. Parking u dvorištu je velika prednost.",
  ],
  [
    "dolina",
    "lejla",
    4,
    "Lijepo mjesto za vikend s djecom. Do tramvaja ima malo hoda, ali se isplati.",
  ],
  [
    "sedef",
    "amar",
    5,
    "Kafa je odlična i kolači su svako jutro svježi. Doručak preporučujem svakome.",
  ],
  [
    "lastavica",
    "emina",
    5,
    "Bašta ispod lipa je predivna ljeti. Jela po narudžbi petkom su posebna priča.",
  ],
  [
    "lastavica",
    "lejla",
    4,
    "Domaća jela i ugodna atmosfera, idealno za proslavu u užem krugu porodice.",
  ],
  [
    "dom",
    "lejla",
    5,
    "Zavjese po mjeri su savršeno sjele, a savjet za raspored nam je otvorio dnevni boravak.",
  ],
  ["brk", "amar", 5, "Brijanje britvom kao nekad. Majstor zna svoj zanat i ne žuri."],
  ["zrno", "emina", 5, "Somuni iz krušne peći su uvijek topli kad dođem rano ujutro."],
  ["mesnica", "lejla", 4, "Kvalitetno meso i ljubazno osoblje. Suho meso iz pušnice je odlično."],
  ["bistrik", "clan", 4, "Došli su isti dan i zamijenili bojler bez nereda. Cijena kao u ponudi."],
];

/**
 * The owner of a business reported one review as false (Prijavljene recenzije); the reviewer
 * added a photo as proof of the visit.
 */
export const reviewReport = {
  business: "lipa",
  author: "amar",
  reason: "no_such_guest",
  explanation:
    "Tog dana nismo imali rezervaciju na ovo ime, a sto za koji gost piše da je čekao nije bio zauzet.",
  proof: "dokaz-posjeta",
};

/**
 * Appointments. `day` counts from today on the clock of Sarajevo (a Sunday moves one day on, or
 * back when it is in the past); `steps` are `[action, resulting state]` in order.
 */
export const bookings = [
  {
    business: "ruza",
    customer: "clan",
    service: "Šišanje i feniranje",
    day: 2,
    hour: 10,
    steps: [["create", "requested"]],
  },
  {
    business: "ruza",
    customer: "emina",
    service: "Manikir",
    day: 3,
    hour: 12,
    steps: [["create", "requested"]],
  },
  {
    business: "ruza",
    customer: "clan",
    service: "Njega lica",
    day: 5,
    hour: 14,
    steps: [
      ["create", "requested"],
      ["approve", "confirmed"],
    ],
  },
  {
    business: "javor",
    customer: "lejla",
    service: "Savjetovanje u studiju",
    day: 1,
    hour: 11,
    steps: [
      ["create", "requested"],
      ["approve", "confirmed"],
    ],
  },
  {
    business: "javor",
    customer: "emina",
    service: "Odabir materijala i boja",
    day: -2,
    hour: 13,
    steps: [
      ["create", "requested"],
      ["approve", "confirmed"],
    ],
  },
  {
    business: "kombi",
    customer: "clan",
    service: "Procjena selidbe u stanu",
    day: 4,
    hour: 9,
    minute: 30,
    steps: [["create", "requested"]],
  },
  {
    business: "most",
    customer: "clan",
    service: "Mali servis",
    day: -9,
    hour: 9,
    steps: [
      ["create", "requested"],
      ["approve", "confirmed"],
      ["complete", "completed"],
    ],
  },
  {
    business: "brk",
    customer: "amar",
    service: "Brijanje britvom",
    day: 1,
    hour: 10,
    steps: [["create", "requested"]],
  },
  {
    business: "brk",
    customer: "amar",
    service: "Šišanje i brada",
    day: -3,
    hour: 17,
    steps: [
      ["create", "requested"],
      ["decline", "declined"],
    ],
  },
  {
    business: "brk",
    customer: "clan",
    service: "Šišanje",
    day: 6,
    hour: 16,
    steps: [
      ["create", "requested"],
      ["approve", "confirmed"],
      ["cancel", "cancelled"],
    ],
  },
  {
    business: "bistrik",
    customer: "lejla",
    service: "Izlazak na teren i procjena",
    day: 2,
    hour: 8,
    steps: [["create", "requested"]],
  },
];

/**
 * Conversations: `business` is written to through its profile by `from`; without it two people
 * write to each other. `messages` are `[sender, text]`, oldest first.
 */
export const threads = [
  {
    business: "lipa",
    from: "clan",
    messages: [
      ["clan", "Selam! Imate li slobodan sto za osam osoba u subotu oko 19 sati?"],
      [
        "startup",
        "Ve alejkumu selam! Imamo, spremit ćemo vam sto uz prozor. Želite li i jela ispod sača?",
      ],
      ["clan", "Može, dvije porcije teletine ispod sača. Hvala puno!"],
      ["startup", "Zapisano. Vidimo se u subotu u 19 sati."],
    ],
  },
  {
    business: "kombi",
    from: "clan",
    messages: [
      [
        "clan",
        "Dobar dan, selimo dvosoban stan s Grbavice na Ilidžu. Kad biste mogli doći na procjenu?",
      ],
      ["business", "Dobar dan! Može u četvrtak u 9:30, zakazala sam vam termin za procjenu."],
    ],
  },
  {
    business: "javor",
    from: "lejla",
    messages: [
      ["lejla", "Zdravo, zanima me nacrt kuhinje u 3D. Šta da ponesem na savjetovanje?"],
      ["startup", "Ponesite tlocrt i nekoliko fotografija prostora, ostalo ćemo zajedno."],
      ["lejla", "Super, vidimo se sutra u 11."],
    ],
  },
  {
    business: "brk",
    from: "amar",
    messages: [
      [
        "amar",
        "Selam, ima li mjesta sutra prije podne za brijanje? Poslao sam i zahtjev za termin.",
      ],
    ],
  },
  {
    from: "lejla",
    to: "clan",
    messages: [
      ["lejla", "Amra, je li ono Restoran Lipa što si preporučila? Idemo u subotu."],
      ["clan", "Jeste! Obavezno probajte pitu i sač."],
    ],
  },
  {
    from: "emina",
    to: "clan",
    messages: [
      ["emina", "Amra, kod koga ste radili kuhinju? Vidjela sam tvoju recenziju za Studio Javor."],
    ],
  },
];

/** `[who asked, whom, accepted]`: friends, and one request that still waits. */
export const connections = [
  ["lejla", "clan", true],
  ["clan", "amar", true],
  ["emina", "clan", false],
];

/** What the member saved, and her own lists; a business in a list is a saved one. */
export const saved = {
  account: "clan",
  businesses: ["lipa", "javor", "dolina", "sedef", "dom"],
  lists: [
    ["Za vikend", ["dolina", "lipa", "sedef"]],
    ["Uređenje stana", ["javor", "dom"]],
  ],
};

/** The three the administration chose for the home page, in order. Never paid for. */
export const featured = ["lipa", "javor", "dolina"];

/**
 * Reports of a business by the rules (Opomene). `inspection` hands the report to the inspector:
 * with `finding` he has sent his finding and the administration decides, without it the task
 * still waits for him.
 */
export const reports = [
  {
    key: "otvorena",
    business: "lastavica",
    reporter: "clan",
    rule: "inaccurate_data",
    details: "Na profilu piše da rade do 22 sata, a u petak su u 20 sati već bili zatvoreni.",
    hours: 5,
  },
  {
    key: "zadatak",
    business: "mesnica",
    reporter: "amar",
    rule: "meat_standard",
    details:
      "Na vratima nema nikakve potvrde o porijeklu mesa, a prodavač nije znao reći odakle je.",
    hours: 30,
    inspection: {
      brief:
        "Provjeri na licu mjesta ima li mesnica istaknuto porijeklo mesa i potvrdu dobavljača.",
      hours: 26,
    },
  },
  {
    key: "nalaz",
    business: "sedef",
    reporter: "emina",
    rule: "inaccurate_data",
    details: "Adresa na profilu vodi u susjednu zgradu, a telefon s profila niko ne podiže.",
    hours: 54,
    inspection: {
      brief: "Provjeri adresu i telefon s profila: prijava kaže da ne odgovaraju stvarnom stanju.",
      hours: 50,
      finding: "confirmed",
      observed:
        "Bistro je u zgradi do one s profila, ulaz je iz dvorišta. Broj s profila pripada bivšem zakupcu prostora.",
      daysAgo: 1,
      photo: "dokaz-nalaz",
    },
  },
  {
    key: "odbacena",
    business: "dom",
    reporter: "lejla",
    rule: "other",
    details: "Zavjese su stigle dva dana kasnije nego što je dogovoreno, bez ikakve poruke.",
    hours: 200,
    dismissed: true,
  },
];

/**
 * Warnings already issued. The business with one, the one with two (the third, which the
 * administration issues itself, suspends it) and the one already suspended by its third.
 * `report` makes a report of that business first; `inspection` makes the inspector's finding it
 * comes from.
 */
export const warnings = [
  {
    key: "bistrik-1",
    business: "bistrik",
    rule: "inaccurate_data",
    finding:
      "Na profilu su navedene usluge grijanja i klimatizacije koje djelatnost ne obavlja. Ispravi opis u roku od sedam dana.",
    days: 9,
    photo: "dokaz-opomena",
    report: {
      reporter: "lejla",
      details: "Zvala sam zbog klime jer tako piše na profilu, a rekli su da to uopće ne rade.",
    },
  },
  {
    key: "kotac-1",
    business: "kotac",
    rule: "inaccurate_data",
    finding:
      "Radno vrijeme na profilu ne odgovara stvarnom: nedjeljom je radnja zatvorena, a profil kaže da radi.",
    days: 30,
  },
  {
    key: "kotac-2",
    business: "kotac",
    rule: "false_review",
    finding:
      "Inspektor je potvrdio da je recenziju s pet zvjezdica napisao zaposlenik djelatnosti s ličnog naloga.",
    days: 12,
    inspection: {
      brief: "Provjeri navode da zaposlenici pišu recenzije vlastite djelatnosti.",
      observed: "Zaposlenik je potvrdio da je recenziju napisao on, na traženje vlasnika.",
    },
  },
  {
    key: "kist-1",
    business: "kist",
    rule: "inaccurate_data",
    finding: "Adresa na profilu je stambena zgrada u kojoj djelatnost nema prostor.",
    days: 41,
  },
  {
    key: "kist-2",
    business: "kist",
    rule: "other",
    finding:
      "Djelatnost je naplatila avans i nije se pojavila u dogovorenom terminu, dva puta zaredom.",
    days: 25,
  },
  {
    key: "kist-3",
    business: "kist",
    rule: "other",
    finding:
      "Inspektor je potvrdio treći slučaj naplaćenog avansa bez obavljenog rada. Ovo je treća opomena.",
    days: 3,
    inspection: {
      brief: "Provjeri novu prijavu o naplaćenom avansu bez obavljenog rada.",
      observed: "Član je pokazao poruke i potvrdu o uplati avansa. Radovi nisu ni započeti.",
    },
  },
];

/** What waits in the administration's support queue. */
export const supportRequests = [
  {
    key: "pomoc",
    actor: "clan",
    subject: "help",
    details:
      "Ne mogu promijeniti profilnu sliku s telefona: nakon izbora fotografije ništa se ne desi.",
    hours: 7,
  },
  {
    key: "zalba",
    actor: "opomene",
    subject: "warning",
    warning: "bistrik-1",
    details:
      "Opis sam ispravio isti dan. Usluge grijanja je radio moj bivši partner i ostale su na profilu greškom.",
    hours: 20,
  },
];

/** Applications of investors (AHI Investment, phase one): a new one and one already answered. */
export const investors = [
  {
    key: "novi",
    name: "Faruk N.",
    email: "faruk@proba.test",
    phone: "+387 61 000 301",
    town: "Sarajevo",
    amount: "10k_to_50k",
    models: ["mudaraba", "musaraka"],
    hours: 9,
  },
  {
    key: "javljeno",
    name: "Sabina O.",
    email: "sabina@proba.test",
    phone: "+387 62 000 302",
    town: "Tuzla",
    amount: "undecided",
    models: ["kard_hasen"],
    hours: 120,
    status: "contacted",
    note: "Razgovarali telefonom, čeka poziv kad pravni okvir bude gotov.",
  },
];

/** One article that is still a draft, beside the published ones the migrations bring. */
export const draftArticle = {
  slug: "fotografije-za-profil-djelatnosti",
  category: "vodici",
  title: "Kako pripremiti fotografije za profil djelatnosti",
  excerpt: "Nekoliko jednostavnih koraka da profil izgleda uredno i na telefonu i na računaru.",
  body: "Fotografiši prostor pri dnevnom svjetlu i bez ljudi u kadru.\n\nZa naslovnu izaberi široku fotografiju, a za galeriju detalje: ulaz, izlog i ono po čemu te ljudi pamte.\n\nOvo je nacrt članka za probu.",
};

/** Ahi credits the seed gives (never bought): `[account, credits]`. Mode "test" only. */
export const credits = [
  ["business", 1500],
  ["startup", 900],
];

/**
 * Sponzorisano, paid with those credits. A banner waits for the administration (`pending`), runs
 * after its approval (`approved`) or was turned down and got its credits back (`rejected`); a
 * place in the category list is on at once (`active`). One banner per city at a time.
 */
export const placements = [
  {
    key: "ceka",
    business: "dolina",
    kind: "banner",
    city: "sarajevo",
    days: 7,
    state: "pending",
    photo: "baner-dolina",
    hours: 4,
  },
  {
    key: "odobren",
    business: "javor",
    kind: "banner",
    city: "zenica",
    days: 14,
    state: "approved",
    photo: "baner-javor",
    hours: 50,
  },
  {
    key: "odbijen",
    business: "dom",
    kind: "banner",
    city: "tuzla",
    days: 7,
    state: "rejected",
    photo: "baner-lipa",
    hours: 80,
  },
  { key: "kategorija", business: "kombi", kind: "category", days: 7, state: "active", hours: 20 },
];

/**
 * Reels. A published one lasts 24 hours, so the seed sets these back to "now" at every start of
 * the trial app (scripts/proba-seed.mjs). `pending` waits for the administration; `rejected`
 * keeps no video, as after a real rejection.
 */
export const reels = [
  {
    key: "lipa",
    business: "lipa",
    video: "reel-lipa",
    state: "published",
    title: "Večeras u Lipi",
    caption: "Sala je spremna, sač je na vatri.",
    days: 9,
  },
  {
    key: "dolina",
    business: "dolina",
    video: "reel-dolina",
    state: "published",
    title: "Dnevni boravak apartmana",
    caption: "Jutarnje svjetlo u najvećem apartmanu.",
    days: 8,
  },
  {
    key: "javor",
    business: "javor",
    video: "reel-javor",
    state: "pending",
    title: "Nova trpezarija",
    caption: "Sto i stolice iz naše radionice.",
    days: 0,
  },
  {
    key: "dom",
    business: "dom",
    state: "rejected",
    title: "Rasprodaja",
    caption: "",
    days: 3,
    reason: "Video prikazuje cijene i logo druge firme. Pošalji snimak vlastite ponude.",
  },
];
/** How long a Reel is; all three videos are six seconds. */
export const reelDurationMs = 6000;
