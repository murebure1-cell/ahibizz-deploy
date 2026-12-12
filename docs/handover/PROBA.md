# Proba: probna aplikacija AhiBizza

Vlasnik je 12. 12. 2026. tražio da prije pull requesta i izdanja dobije cijelu redizajniranu aplikaciju u koju
može ući i sve koristiti, „baš kao da je uživo aplikacija, ali prototip da ja prođem kroz sve moguće
situacije”, i odobrio drugu aplikaciju u svom OctaDeployu na `https://proba.ahibizz.com`.

## 1. Šta je proba

- Ista aplikacija kao živa, s vlastitom praznom bazom u koju se pri prvom pokretanju upišu izmišljeni nalozi,
  djelatnosti i situacije. Sve je izmišljeno: adrese su na `@proba.test`, a svaka djelatnost u opisu ima
  „Primjer: ova djelatnost je izmišljena za probu.”
- Uključuje je samo postavka `AHIBIZZ_PROBA=1` na serveru. Bez nje se aplikacija ponaša kao i do sada.
- Uz logo stoji oznaka „Proba”, cijeli sajt šalje `X-Robots-Tag: noindex, nofollow`, a `robots.txt` zabranjuje
  sve. Proba je ipak javno dostupna svakom ko zna adresu.
- Kod je samo na grani `claude/proba`. Ne ide u `integration/ahibizz`, `main` ni u živu aplikaciju. Kako grana
  stiže do OctaDeploya (npr. posebna grana u `ahibizz-deploy`) radi Ahi Deploy, uz vlasnikovo „da”.

## 2. Postavke u OctaDeployu (nova aplikacija, ne app 213)

Vrijednosti upisuje vlasnik u OctaDeploy. Ne pišu se u chat ni u Git.

| Postavka | Čemu služi |
|---|---|
| `DATABASE_URL` | Nova, prazna baza samo za probu. Nikad baza žive aplikacije. |
| `BETTER_AUTH_URL` | `https://proba.ahibizz.com` |
| `BETTER_AUTH_SECRET` | Nova tajna samo za probu (ne ona sa žive aplikacije), najmanje 32 znaka. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Po želji. Slanje maila stvarnim adresama (potvrda registracije, zaboravljena lozinka). Bez njih proba radi i posijani nalozi ulaze, ali se nijedan mail ne šalje, pa se nova registracija ne može potvrditi. Ako se upišu, upisuju se sve; samo dio postavki je greška i prijava tada ne radi. |
| `AHIBIZZ_OPENING_AT` | `off`: proba je otvorena, bez stranice „Uskoro”. |
| `AHIBIZZ_PROBA` | `1`: uključuje probni način. |
| `AHIBIZZ_PROBA_PASSWORD` | Lozinka svih posijanih naloga, 12 do 128 znakova. Čita se samo pri prvom sijanju. |

Po želji, za probno plaćanje karticom (dio 6): `AHIBIZZ_BILLING=test`, `DODO_TEST_API_KEY`,
`DODO_TEST_WEBHOOK_SECRET`, `DODO_TEST_PRODUCT_BASIC`, `DODO_TEST_PRODUCT_STARTUP`,
`DODO_TEST_PRODUCT_BUSINESS`, `DODO_TEST_PRODUCT_CREDITS_SMALL`, `DODO_TEST_PRODUCT_CREDITS_MEDIUM`,
`DODO_TEST_PRODUCT_CREDITS_LARGE`.

Ne postavljaju se: `AHIBIZZ_INGRESS_*` (zaštita ulaza na probi ostaje isključena) i ništa od `DODO_LIVE_*`.
Mapa (`GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_MAP_ID`), prijava Googleom (`GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`), AhiDot (`ANTHROPIC_API_KEY`) i obavijesti na telefon (`FCM_*`) nisu potrebni; šta bez
njih ne radi piše u dijelu 7.

Trajni disk nije potreban: fotografije i videi su u bazi.

## 3. Domena

1. DNS kod Octagon Solution: zapis za `proba.ahibizz.com` prema OctaDeploy serveru (isti kao za
   `ahibizz-deploy.octadeploy.com`; vidi `GOOGLE-PLAY.md`).
2. U OctaDeployu domena `proba.ahibizz.com` i TLS na novoj aplikaciji.
3. `ahibizz.com` i app 213 se ne diraju.

## 4. Prvo pokretanje

Pri startu (`scripts/start.mjs`) redom: provjera baze, migracije, sjeme, server. U logu treba stajati
`Proba seed: done (14 accounts, 19 businesses).` Svako sljedeće pokretanje ispiše
`Proba seed: this database was seeded before; nothing was added.` i ništa ne dodaje ni ne briše.

- Lozinku (`AHIBIZZ_PROBA_PASSWORD`) upiši prije prvog pokretanja. Bez nje se sjeme ne izvrši (u logu:
  `Proba seed did not run: AHIBIZZ_PROBA_PASSWORD is not set …`), a aplikacija se pokrene prazna.
- Ako baza već ima naloge koje nije napravilo sjeme, proba se ne pokreće (izlaz 78, bez migracija i izmjena:
  `Proba refused to start …`). To čuva živu bazu od greške u `DATABASE_URL`. Isto se desi ako se neko
  registruje na praznoj probi prije nego što sjeme prođe: tada napravi novu praznu bazu.
- Na adresama žive aplikacije (`ahibizz.com`, `www.ahibizz.com`, `app.ahibizz.com`,
  `ahibizz-deploy.octadeploy.com`) probni način se ne uključuje ni kad je `AHIBIZZ_PROBA=1`.

## 5. Nalozi

Svi imaju istu lozinku, onu iz `AHIBIZZ_PROBA_PASSWORD`.

| Adresa | Ko je | Šta pokazuje |
|---|---|---|
| `admin@proba.test` | Administracija | Sve što stiže na odluku. |
| `inspektor@proba.test` | Nedim Š., inspektor (Sarajevo, Zenica, Tuzla) | Zadatak i poslani nalazi na `/inspekcija`. |
| `clan@proba.test` | Amra H., član | Početna, termini, poruke, liste, prijatelji, obavijesti. |
| `lejla@`, `amar@`, `emina@proba.test` | Članovi | Druga strana poruka, recenzija i prijava; Emina je provjerena osoba. |
| `basic@proba.test` | Senad B., Basic | Jedna djelatnost (Berbernica Brk) sa zahtjevom za termin. |
| `startup@proba.test` | Haris M., Startup | Tri djelatnosti: Restoran Lipa, Studio Javor, Salon Ruža. |
| `business@proba.test` | Selma K., Business | Osam djelatnosti u svim stanjima, krediti i Sponzorisano. |
| `opomene@proba.test` | Tarik V., Business | Djelatnosti s jednom, dvije i tri opomene. |
| `nepotvrden@proba.test` | Dino R. | Nije potvrdio e-mail: prijava ga odbija. |
| `ceka@proba.test` | Ilma T. | Čeka odobrenje administracije: prijava je odbija. |
| `suspendovan@proba.test` | Kenan Z. | Suspendovan nalog: prijava ga odbija. |
| `pretprijava@proba.test` | Mirza P. | Pretprijavljen, bez lozinke (Stolarija Hrast). |

Za registraciju od početka koristi svoju stvarnu adresu: potvrda stiže mailom ako su mail postavke upisane
(dio 2), a nalog zatim čeka u administraciji. Bez mail postavki potvrda ne stiže, pa se nova registracija ne
može dovršiti.

## 6. Gotove situacije i gdje se vide

**Administracija** (`admin@proba.test`)

| Situacija | Gdje |
|---|---|
| „Čeka tebe”: nepotvrđen i neodobren nalog, nova djelatnost, žalba na opomenu, prijava investitora, pitanje za pomoć, izmjene djelatnosti, Reel, nove fotografije | `/administracija` (Danas) |
| Nalozi u svakom stanju | Članovi |
| Na pregledu (Kafeterija Zumbul), Izmjene čekaju (Autoservis Most, Dom i stil), Nacrt (Cvjećara Behar), Bez tačke (Pekara Zrno), Arhivirana (Slastičarna Sedef), Suspendovana (Moleraj Kist) | Djelatnosti |
| Nalaz inspektora s dokazom (Bistro Sedef), inspektor poslan (Mesnica Kamenica), prijava člana (Aščinica Lastavica), prijavljena recenzija (Restoran Lipa) | `/administracija/opomene` |
| Jedna opomena i žalba (Instalacije Bistrik), dvije (Vulkanizer Kotač), tri i suspenzija (Moleraj Kist) | `/administracija/opomene/izdate` |
| Inspektor i njegovi gradovi | `/administracija/inspektori` |
| Prijavljena recenzija s dokazom vlasnika | `/administracija/prijavljene-recenzije` |
| Žalba na opomenu i pitanje za pomoć | `/administracija/zahtjevi` |
| Prijave investitora: nova i kontaktirana | `/administracija/investitori` |
| Pretprijava koja čeka obavijest | `/administracija/pretprijave` |
| Reel na pregledu, objavljeni i odbijeni | `/administracija/reels` |
| Baner koji čeka, odobren i odbijen (krediti vraćeni) | `/administracija/sponzorisano` |
| Istaknute djelatnosti | `/administracija/istaknute` |
| Ko ima koju članarinu (cijene iz `src/lib/packages.ts`), brojke iz baze | Članarine i brojke |
| Četiri objavljena članka i jedan nacrt | `/administracija/sadrzaj/clanci` |

**Član** (`clan@proba.test`)

| Situacija | Gdje |
|---|---|
| Reels danas, istaknute djelatnosti, kategorije | Početna |
| Jelovnik, porijeklo mesa (navod vlasnika, nije Halal certifikat), galerija, recenzije | profil „Restoran Lipa” |
| Termini: dva čekaju potvrdu, jedan potvrđen; u historiji obavljen i otkazan | Termini |
| Četiri razgovora, tri nepročitana | Poruke |
| Sačuvano s listama „Za vikend” i „Uređenje stana” | Sačuvano |
| Dva prijatelja i jedan zahtjev | Profil, Prijatelji |
| Obavijesti | zvono |

**Vlasnici djelatnosti**

| Situacija | Nalog i mjesto |
|---|---|
| Zahtjevi za termin koji čekaju odobrenje | `startup@`, Danas, izaberi „Salon Ruža”; `basic@`, Danas |
| Poziv „Dopuni djelatnost” (Salon Ruža nema fotografije) | `startup@`, Danas |
| Reel čeka pregled; sedmični broj Reelsa po članarini | `startup@`, `/nalog/reels` |
| Odbijen Reel s razlogom | `business@`, `/nalog/reels` |
| Izmjene i fotografije koje čekaju administraciju, nacrt, arhivirana | `business@`, Djelatnosti |
| Opomene s „Uloži žalbu”, suspendovana djelatnost, djelatnost na pregledu | `opomene@`, Djelatnosti (otvori djelatnost) |
| Odbijen termin | `amar@`, Termini, Historija |
| Zadatak inspektora i poslani nalazi | `inspektor@`, `/inspekcija` |
| Ahi krediti i Sponzorisano (samo uz Dodo test, dio 7) | `business@` i `startup@`, `/naplata/krediti`, `/naplata/sponzorisano` |

Oznaku provjere imaju samo Restoran Lipa, Apartmani Dolina i Emina S., odlukom administracije; ne prati
članarinu, kredite ni isticanje.

**Reels** traju 24 sata kao na živoj aplikaciji. Dva posijana se ponovo objave pri svakom pokretanju probe i
zatim svakih šest sati dok proba radi, pa su na Početnoj kad god je otvoriš. Reel koji je administracija
uklonila ili ga je vlasnik povukao ostaje takav.

## 7. Plaćanje

Stvarne naplate nema ni u jednom slučaju.

- **Bez Dodo postavki** (osnovno): naplata je isključena. Stranice `/naplata` ne postoje, vlasnik ne vidi
  kredite ni Sponzorisano, a administracija vidi „Naplata isključena” i članarine dodjeljuje ručno.
  Posijani krediti i baneri vide se samo u administraciji.
- **S Dodo test postavkama** (dio 2): vlasnik vidi članarinu, pakete kredita, stanje i historiju
  (`business@` 1.000, `startup@` 200 kredita) i Sponzorisano; plaćanje ide Dodovom probnom karticom, bez
  novca. U Dodo test načinu treba: probni API ključ, tri proizvoda za članarine (zapisani u
  `DODO-PRIPREMA.md`), tri jednokratna proizvoda za pakete kredita (20, 50 i 100 KM) i webhook na
  `https://proba.ahibizz.com/api/checkout/webhook` s njegovom tajnom.
- Nalog se ne može označiti plaćenim mimo Doda; sjeme članarine upisuje kao ručnu dodjelu administracije.

## 8. Šta proba ne radi kao živa aplikacija

- Mail na adrese `@proba.test` se ne šalje, jer ne postoje. Zato posijani nalozi ne mogu tražiti novu
  lozinku. Stvarne adrese dobijaju mail normalno ako su mail postavke upisane; bez njih se ne šalje nijedan
  mail.
- Bez ključeva: mapa piše „Mapa trenutno nije dostupna”, AhiDot ne odgovara, prijave Googleom nema, a
  obavijesti stižu samo u aplikaciju, ne na telefon.
- Datumi u sjemenu su vezani za dan sijanja, pa primjeri vremenom zastare (termini prođu, „jučer” postane
  „prije mjesec dana”).
- Sve što uradiš u probi (odobriš, odbiješ, izdaš opomenu) ostaje urađeno; početno stanje vraća samo nova
  baza.
- Brojke u administraciji su stvarne brojke probne baze, ne žive aplikacije.

## 9. Gašenje, vraćanje na početak, brisanje

- **Vraćanje na početak:** nova prazna baza u `DATABASE_URL` i ponovno pokretanje. Sjeme nikad ne briše.
- **Promjena lozinke posijanih naloga:** vrijedi samo uz novu bazu, jer se lozinka čita pri prvom sijanju.
- **Gašenje:** zaustavi aplikaciju u OctaDeployu. Samo uklanjanje `AHIBIZZ_PROBA` nije gašenje: aplikacija
  bi ostala otvorena s probnim podacima, bez oznake i s dozvoljenim indeksiranjem.
- **Brisanje:** obriši aplikaciju i njenu bazu u OctaDeployu, DNS zapis `proba.ahibizz.com` i, ako su
  korišteni, Dodo test webhook i probne proizvode za kredite. Grana `claude/proba` se briše kad vlasnik
  završi pregled; u `integration/ahibizz` ne ulazi ništa od probe.
