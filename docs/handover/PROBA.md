# Proba: probna aplikacija AhiBizza

Vlasnik je 12. 12. 2026. tražio da prije pull requesta i izdanja dobije cijelu redizajniranu aplikaciju u koju
može ući i sve koristiti, „baš kao da je uživo aplikacija, ali prototip da ja prođem kroz sve moguće
situacije”, i odobrio drugu aplikaciju u svom OctaDeployu na `https://proba.ahibizz.com`.

## 1. Šta je proba

- Ista aplikacija kao živa, s vlastitom praznom bazom u koju se pri prvom pokretanju upišu izmišljeni nalozi,
  djelatnosti i situacije. Sve je izmišljeno: adrese su na `@proba.test`, a svaka djelatnost u opisu ima
  „Primjer: ova djelatnost je izmišljena za probu.”
- Uključuje je samo postavka `AHIBIZZ_PROBA=1` na serveru. Bez nje se aplikacija ponaša kao i do sada.
- Uz logo stoji oznaka „Proba” (u zaglavlju, u redu s logom; na širokom zaglavlju administracije i inspekcije
  ispod loga, da riječ „Administracija” zadrži svoje mjesto), cijeli sajt šalje `X-Robots-Tag: noindex, nofollow`, a `robots.txt` zabranjuje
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

Za plaćanje se ne upisuje ništa: bez postavki naplate proba plaća kroz ugrađeno „probno plaćanje” (dio 7),
bez ključa, bez Dodo naloga i bez novca.

Po želji, umjesto toga, pravi Dodo test način (dio 7): `AHIBIZZ_BILLING=test`, `DODO_TEST_API_KEY`,
`DODO_TEST_WEBHOOK_SECRET`, `DODO_TEST_PRODUCT_BASIC`, `DODO_TEST_PRODUCT_STARTUP`,
`DODO_TEST_PRODUCT_BUSINESS`, `DODO_TEST_PRODUCT_CREDITS_SMALL`, `DODO_TEST_PRODUCT_CREDITS_MEDIUM`,
`DODO_TEST_PRODUCT_CREDITS_LARGE`. Te postavke imaju prednost: s njima se probno plaćanje ne uključuje. Ako
su upisane samo djelimično, naplata je isključena (greška u logu), a probno plaćanje se ni tada ne uključuje.

Ne postavljaju se: `AHIBIZZ_INGRESS_*` (zaštita ulaza na probi ostaje isključena) i ništa od `DODO_LIVE_*`.
`AHIBIZZ_BILLING=live` na probi ne uključuje ništa: naplata tada ostaje isključena.
Mapa (`GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_MAP_ID`), prijava Googleom (`GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`), AhiDot (`ANTHROPIC_API_KEY`) i obavijesti na telefon (`FCM_*`) nisu potrebni; šta bez
njih ne radi piše u dijelu 8.

Trajni disk nije potreban: fotografije i videi su u bazi.

## 3. Domena

1. DNS kod Octagon Solution: zapis za `proba.ahibizz.com` prema OctaDeploy serveru (isti kao za
   `ahibizz-deploy.octadeploy.com`; vidi `GOOGLE-PLAY.md`).
2. U OctaDeployu domena `proba.ahibizz.com` i TLS na novoj aplikaciji.
3. `ahibizz.com` i app 213 se ne diraju.

## 4. Prvo pokretanje

Pri startu (`scripts/start.mjs`) redom: provjera baze, migracije, sjeme, server. U logu treba stajati
`Proba seed: done (15 accounts, 20 businesses).` Svako sljedeće pokretanje ispiše
`Proba seed: this database was seeded before; nothing was added.` i ništa ne dodaje ni ne briše.

Baza koja je posijana prije nego što je sjeme dobilo dodatak (dio 10) pri sljedećem pokretanju dobije samo taj
dodatak, jednom: `Proba seed: added nove-funkcije to the seeded database (now 15 accounts, 20 businesses).`
(ili `added v5-ekrani, nove-funkcije …` ako nema nijedan). Ako je
u probi u međuvremenu nešto urađeno na istom mjestu, taj red dodatka se preskoči i log kaže koliko ih je
(`… N rows were left out because the trial holds its own there`).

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
| `clan@proba.test` | Amra H., član | Početna, termini (usluge, smještaj, najam vozila), poruke, liste, prijatelji, obavijesti. |
| `lejla@`, `amar@`, `emina@proba.test` | Članovi | Druga strana poruka, recenzija i prijava; gosti smještaja i najma vozila; Emina je provjerena osoba, a Amarov zahtjev za verifikaciju čeka administraciju. |
| `novi@proba.test` | Adnan Č., novi član | Prazan profil: „Dopuni profil” (0 od 3). |
| `basic@proba.test` | Senad B., Basic | Jedna djelatnost (Berbernica Brk) sa zahtjevom za termin. |
| `startup@proba.test` | Haris M., Startup | Tri djelatnosti: Restoran Lipa, Studio Javor, Salon Ruža; odgovori na recenzije, osoblje salona. |
| `business@proba.test` | Selma K., Business | Devet djelatnosti u svim stanjima (pretraga u „Moje djelatnosti”), Apartmani Dolina s tri jedinice, Rent a car Jablan s tri vozila, krediti i Sponzorisano. |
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
| Žalba na opomenu, pitanje za pomoć i zahtjev za verifikaciju profila (Amar D.) | `/administracija/zahtjevi` |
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
| Termini: usluge koje čekaju i potvrđena; boravak koji traje i zahtjev za boravak; zahtjev za najam; u historiji obavljen, odbijen i otkazan termin, odbijen boravak, otkazan najam | Termini; detalj i „Otkaži” na `/nalog/termini/…` |
| „Sve recenzije” s raspodjelom ocjena i odgovorima vlasnika, „Sve fotografije”, „Prikaži sve pogodnosti”, cijeli jelovnik, pet dobavljača mesa | profili „Restoran Lipa” (11 recenzija) i „Apartmani Dolina” (10 recenzija, jedna „Uz dokaz”); galerije i kod „Studio Javor” |
| Zahtjev za boravak od izbora jedinice do „Zahtjev je poslan” | profil „Apartmani Dolina”, „Rezerviši” (bilo koji član osim vlasnice) |
| Najam vozila na dan i na sat | profil „Rent a car Jablan” (Mostar) |
| „Dopuni profil” od početka | `novi@`, Profil |
| Najava novosti „Primjer: nova karta djelatnosti” s dugmetom „Otvori kartu” | svaki nalog pri prvom ulasku (jednom po nalogu); administracija je vidi u novostima |
| Razgovor s fotografijom i oznakom „Pročitano” | `clan@`, Poruke, „Apartmani Dolina” (druga strana: `business@`) |
| Broj osoba („Ko dolazi?”), kućni red i pravila otkazivanja | profil „Apartmani Dolina”, „Rezerviši”; Apartman Vrelo prima najviše 4, Igman 2, Bašta nema granicu |
| Galerija u redoslijedu koji je postavio vlasnik | profil „Restoran Lipa” (vlasnik ga mijenja u `startup@`, Djelatnosti, Fotografije) |
| Poslan zahtjev za verifikaciju profila | `amar@`, `/nalog/verifikacija` |
| Četiri razgovora, tri nepročitana | Poruke |
| Sačuvano s listama „Za vikend” i „Uređenje stana” | Sačuvano |
| Dva prijatelja i jedan zahtjev | Profil, Prijatelji |
| Obavijesti | zvono |

**Vlasnici djelatnosti**

| Situacija | Nalog i mjesto |
|---|---|
| Zahtjevi za termin koji čekaju odobrenje | `startup@`, Danas, izaberi „Salon Ruža”; `basic@`, Danas |
| Zahtjev za boravak s brojem osoba (2 odraslih i 1 dijete, Emina S.) i pravilom otkazivanja pod kojim je poslan | `business@`, Kalendar, „Apartmani Dolina” |
| Smještaj: tri zahtjeva „Čeka odgovor”, kalendar po jedinici sa zauzetim, potvrđenim i zatvorenim danima, boravak koji traje i dolazak danas | `business@`, Danas ili Kalendar, „Apartmani Dolina” |
| Najam vozila: zahtjevi koji čekaju, kalendar po vozilu, zatvoreni dani | `business@`, Kalendar, „Rent a car Jablan” |
| „Moje djelatnosti”: devet djelatnosti, pretraga po nazivu, gradu i kategoriji, kartice i lista | `business@`, Djelatnosti |
| Poziv „Dopuni djelatnost” (Salon Ruža nema fotografije) | `startup@`, Danas |
| Reel čeka pregled; sedmični broj Reelsa po članarini | `startup@`, `/nalog/reels` |
| Odbijen Reel s razlogom | `business@`, `/nalog/reels` |
| Izmjene i fotografije koje čekaju administraciju, nacrt, arhivirana | `business@`, Djelatnosti |
| Opomene s „Uloži žalbu”, suspendovana djelatnost, djelatnost na pregledu | `opomene@`, Djelatnosti (otvori djelatnost) |
| Odbijen termin | `amar@`, Termini, Historija |
| Zadatak inspektora i poslani nalazi | `inspektor@`, `/inspekcija` |
| Ahi krediti i Sponzorisano (probno plaćanje, dio 7) | `business@` i `startup@`, `/naplata/krediti`, `/naplata/sponzorisano` |
| Kupovina članarine, odbijena kartica, odustajanje (probno plaćanje, dio 7) | `basic@`, `/naplata`, „Članarine” |

Oznaku provjere imaju samo Restoran Lipa, Apartmani Dolina i Emina S., odlukom administracije; ne prati
članarinu, kredite ni isticanje.

**Reels** traju 24 sata kao na živoj aplikaciji. Dva posijana se ponovo objave pri svakom pokretanju probe i
zatim svakih šest sati dok proba radi, pa su na Početnoj kad god je otvoriš. Reel koji je administracija
uklonila ili ga je vlasnik povukao ostaje takav.

## 7. Plaćanje

Stvarne naplate nema ni u jednom slučaju. Proba nikad ne radi sa živim Dodo postavkama.

### Probno plaćanje (osnovno, bez ijedne postavke)

Kad je `AHIBIZZ_PROBA=1`, a `AHIBIZZ_BILLING` nije ni `test` ni `live`, proba plaća kroz ugrađeni simulator
Doda. Vlasnik prolazi cijeli tok plaćanja bez ključa i bez novca; nijedan zahtjev ne ide prema Dodu.

**Šta se vidi.** Sve stranice naplate rade kao na živoj aplikaciji: `/naplata` („Moja članarina” i
„Članarine”), plaćanje, računi, Ahi krediti (`business@` 1.000, `startup@` 200 kredita) i Sponzorisano.
Administracija piše „Naplata uključena · probno plaćanje”. Tamo gdje na živoj aplikaciji stoji Dodov okvir s
poljima za karticu, u probi stoji ploča „Probno plaćanje · Ništa se ne naplaćuje” s nazivom i iznosom onoga
što se kupuje i tri radnje:

- „Plati (proba)”: plaćanje prolazi. Članarina se uključi, odnosno krediti se dodaju, i otvori se ista
  stranica „Plaćeno” kao uživo, s dodatnim redom da novac nije skinut i da račun nije poslan.
- „Kartica odbijena (proba)”: isti ekran „Plaćanje nije prošlo” koji bi vidio član kome banka odbije
  karticu. Ništa se ne mijenja; može se pokušati ponovo.
- „Odustani”: nazad, bez ičega.

Ostatak ekrana je namjerno isti kao uživo, pa i dalje piše „Plaćanje obrađuje Dodo Payments”, na „Plaćeno”
„Račun je poslan na email”, a u administraciji uz promjenu članarine „Dodo: plaćena članarina …”; da je riječ
o probi kažu ploča i red ispod „Plaćeno”. Ista ploča postoji i kao stranica `/naplata/proba/<sesija>` (adresa
koju simulator daje na mjestu Dodove adrese za plaćanje); vidi je samo nalog čija je narudžba.

**Kako radi.** Simulator stoji na mjestu Dodovog API-ja (`src/server/billing/proba-dodo.ts`), u istom
procesu. Sav kod aplikacije radi neizmijenjen: narudžbe, prijem događaja, članstvo, krediti, računi i
povremeni prolaz kroz naplatu. „Plati (proba)” i „Kartica odbijena (proba)” upišu ishod u simulator, a on
aplikaciji javi isto što javlja Dodo (`payment.succeeded` i `subscription.active`, odnosno
`payment.failed`), potpisano, istom prijemniku koji obrađuje webhook (`src/server/billing/proba-checkout.ts`).
Šta član dobija odlučuje taj kod, kao uživo; ništa što pošalje preglednik ne označava narudžbu plaćenom.
Iznosi su iz cjenovnika aplikacije.

**Šta pokriva.**

| Tok | Kako se vidi |
|---|---|
| Kupovina članarine Basic, Startup ili Business | `basic@`, `/naplata`, „Članarine”, izaberi članarinu, „Plati (proba)” |
| Basic dok traje besplatni period | Danas 0, prva naplata kad period istekne |
| Odbijena kartica i novi pokušaj | „Kartica odbijena (proba)” |
| „Moja članarina”: stanje, sljedeće plaćanje, probna kartica Visa •••• 4242 | `/naplata` nakon kupovine |
| Računi | Lista je prava; PDF je jedna stranica na kojoj piše da nije stvarna faktura i da novac nije skinut |
| Otkazivanje do kraja plaćenog mjeseca | „Otkaži članarinu” |
| Prelazak na drugu članarinu od sljedećeg plaćanja i odustajanje od prelaska | „Moja članarina” |
| Obnova nakon mjesec dana | Kad datum naplate prođe, simulator upiše uplatu za novi mjesec (ili završi otkazanu članarinu, ili uključi zakazanu), a aplikacija to pročita sama, kao kad Dodov događaj ne stigne. Vrijeme se ne može ubrzati, pa se ovo vidi tek nakon mjesec dana. |
| Paket kredita, stanje, historija i trošenje na Sponzorisano | `startup@`, `/naplata/krediti`, zatim `/naplata/sponzorisano`. Baner za Sarajevo je u sjemenu već zauzet, pa za baner izaberi drugi grad. |
| Administracija: članarina i stanje naplate po nalogu, baner na pregledu | `admin@`: „Članarine i brojke”, kolona „Naplata” („Plaćeno do …”, „Otkazano, važi do …”), i „Sponzorisano” (s „Danas”). Posebne liste pojedinačnih uplata aplikacija nema ni uživo. |

**Šta ne pokriva.** Ovi koraci u probnom plaćanju ne postoje i ništa se umjesto njih ne izmišlja:

- Neuspjela obnova, stanje „problem s plaćanjem” i unos nove kartice. Simulator nikad ne odbije obnovu, a na
  zahtjev za novu karticu odgovara da to ne simulira.
- Povrat novca i spor s bankom.
- Dodatna potvrda kartice (3-D Secure) i sam izgled Dodovog okvira s poljima za karticu.
- Dodovi emailovi (račun nakon uplate) i Dodove naknade; naknada po uplati ostaje nepoznata.
- Brisanje naloga dok članarina traje: aplikacija ga odbija dok pretplata postoji, a u probi nema Dodovog
  panela u kojem bi se odmah ugasila. Otkazana članarina se završi kad istekne plaćeni mjesec.
- Probno plaćanje pokazuje kako se ponaša aplikacija. O samom Dodu ne dokazuje ništa: da li webhook stiže,
  šta Dodo naplati pri prelasku na drugu članarinu i slično provjerava se samo u Dodo test načinu
  (`DODO-PRIPREMA.md`).

**Zaštite.**

- Simulator radi samo dok je uključen probni način, koji se na adresama žive aplikacije ne uključuje (dio 4).
  Bez `AHIBIZZ_PROBA=1` naplata je kao i do sada: bez postavki isključena, a stranica i interfejs probnog
  plaćanja vraćaju 404 i ništa ne čitaju ni ne upisuju.
- Prave Dodo postavke imaju prednost (dio 2). `AHIBIZZ_BILLING=live` se na probi odbija.
- Simulator ne poziva mrežu. Adresa u njegovoj konfiguraciji (`dodo.proba.invalid`) ne postoji, a „ključ” i
  tajna za potpis nisu ključevi nijednog naloga: tajna se pravi pri pokretanju, živi samo u memoriji i ne
  ispisuje se.
- Javna adresa webhooka (`/api/checkout/webhook`) u probnom plaćanju vraća 404: Dodo je ne zove, a
  simulator događaje predaje unutar servera.
- Članarina, krediti i isticanje ni u probi ne daju oznaku provjere ni Halal oznaku.
- Stanje simulatora (sesije, uplate, pretplate) je u tabeli `proba_dodo` u bazi probe, pa preživljava
  restart. Tabelu pravi sam simulator pri prvoj upotrebi; migracije probe ostaju iste kao na živoj aplikaciji.

Provjere: `tests/proba-billing.test.ts` (u `pnpm check`) i `tests/integration/proba-billing.test.mjs` (cijeli
tok na pravoj bazi).

### Dodo test način (po želji)

S `AHIBIZZ_BILLING=test` i svim vrijednostima iz dijela 2 proba radi s pravim Dodo test načinom, isto kao
prije probnog plaćanja: plaća se u Dodovom okviru njegovom probnom karticom, bez novca. U Dodo test načinu
treba: probni API ključ, tri proizvoda za članarine (zapisani u `DODO-PRIPREMA.md`), tri jednokratna
proizvoda za pakete kredita (20, 50 i 100 KM) i webhook na `https://proba.ahibizz.com/api/checkout/webhook`
s njegovom tajnom. Prelazak s probnog plaćanja na Dodo test traži novu praznu bazu (dio 9): probne uplate i
pretplate su upisane u istom, test načinu, a Dodo za njih ne zna.

Nalog se ni u jednom načinu ne može označiti plaćenim mimo naplate; sjeme članarine upisuje kao ručnu
dodjelu administracije.

## 8. Šta proba ne radi kao živa aplikacija

- Mail na adrese `@proba.test` se ne šalje, jer ne postoje. Zato posijani nalozi ne mogu tražiti novu
  lozinku. Stvarne adrese dobijaju mail normalno ako su mail postavke upisane; bez njih se ne šalje nijedan
  mail.
- Bez ključeva: mapa piše „Mapa trenutno nije dostupna”, AhiDot ne odgovara, prijave Googleom nema, a
  obavijesti stižu samo u aplikaciju, ne na telefon.
- Fotografije su one koje sjeme već ima. Galerije su dopunjene isječcima istih fotografija, pa se prizori
  ponavljaju i mjestimično su mekani; slike vozila, naslovna i logo „Rent a car Jablan” su crteži napravljeni
  kodom. Ništa nije preuzeto s interneta. Vozila nose marku „Ostalo”, da se ne imenuje nijedan proizvođač.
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
  korišteni, Dodo test webhook i probne proizvode za kredite. Stanje probnog plaćanja (tabela `proba_dodo`)
  nestaje s bazom. Grana `claude/proba` se briše kad vlasnik
  završi pregled; u `integration/ahibizz` ne ulazi ništa od probe.

## 10. Dodaci sjemenu

Osnovni svijet (`scripts/proba-data.mjs`) se više ne mijenja, jer je baza probe već posijana iz njega. Ono što
novi ekrani traže ide u `scripts/proba-dodaci.mjs` kao novi unos u nizu `dodaci`, s vlastitim ključem. Sjeme
svaki dodatak primijeni jednom: na novoj bazi odmah iza osnove, a na već posijanoj pri sljedećem pokretanju, i
ključ upiše u oznaku `proba.seed` u `platform_settings` (`dodaci: [...]`). Dodatak čiji je ključ u oznaci se
više ne primjenjuje, pa pokretanje svakih šest sati i dalje samo vraća Reels.

- Na već posijanoj bazi svaki red dodatka ide za sebe. Ako u probi na tom mjestu već postoji nešto (recenzija
  istog člana, termin u isti sat, zauzeti dani), red se preskoči, a ostalo ide dalje. Izmjene posijanih
  vrijednosti (pogodnosti, dobavljači mesa, vještine) rade se samo dok vrijednost stoji kako je posijana.
  Sjeme ništa ne briše i ne vraća stanje zahtjeva.
- Prvi dodatak je `v5-ekrani`: nalog `novi@`, djelatnost „Rent a car Jablan”, 12 fotografija u galerijama
  (Lipa, Dolina, Javor), sve pogodnosti (Lipa, Dolina), tri dobavljača mesa, vještine na sedam profila, 20
  recenzija s 9 odgovora vlasnika i jednim dokazom, dvije osobe u Salonu Ruža, 6 termina usluge, 3 jedinice i
  13 boravaka u Apartmanima Dolina, 3 vozila i 8 najmova, zahtjev za verifikaciju.
- Drugi dodatak je `nove-funkcije`: redoslijed galerije Restorana Lipa, najviše osoba na dvije jedinice,
  kućni red i pravilo otkazivanja Apartmana Dolina (tekstovi počinju s „Primjer:”), zahtjev za boravak s
  odraslima i djetetom, razgovor s jednom fotografijom koji je druga strana pročitala, objavljena novost
  „Primjer: nova karta djelatnosti” s engleskim prijevodom i pristanak na pravila zajednice za dva naloga
  koja još čekaju (`nepotvrden@`, `ceka@`). Pristanak imaju svi nalozi osim pretprijavljenog, koji se još
  nije registrovao.
- **Novi dodatak**: dodaj novi objekat na kraj niza `dodaci` s novim
  ključem i koristi postojeće dijelove (`accounts`, `businesses`, `gallery`, `reviews`, `bookings`, `stays`,
  `rentals`, `threads`, `news` …). Boravci kasnijeg dodatka nose `stays.series`, da se ne sudare s ranijim. Za novu vrstu redova dodaj dio u dodatak i jedan red u `seedDodatak` u
  `scripts/proba-seed.mjs`, s upisom kroz `ctx.step`. Dodatak koji je izašao se ne uređuje, samo se dodaje
  sljedeći. `tests/proba.test.ts` provjerava pravila podataka i da sjeme primjenjuje svaki dio.
- Nova skripta koju sjeme uvozi mora stajati i u `Dockerfile` (red s `proba-*.mjs`); test to provjerava.
