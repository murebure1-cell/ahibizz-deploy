# AhiBizz — definicija aplikacije

Stanje na 25. 11. 2026. Ovaj dokument kaže gdje šta živi, kako se dijelovi spajaju i kako se
aplikacija ponaša. Svaka nova izmjena mora se uklopiti u njega; ako ne može, prvo se mijenja ovaj
dokument, pa tek onda kod.

Oznake: **[važi]** je već tako u kodu, **[cilj]** je dogovoreno ali još nije izgrađeno.

## 1. Šta je AhiBizz

Imenik djelatnosti s ljudima iza njih: posjetilac traži uslugu, vidi djelatnost, piše joj ili
zakazuje termin. Vlasnik djelatnosti uređuje svoj profil, odgovara na poruke i vodi termine.
Vlasnik platforme pregleda nove naloge i odobrava sadržaj.

Četiri lica iste aplikacije:

| Lice | Ko ga koristi | Adresa |
|---|---|---|
| Javno | svako | `ahibizz.com` **[važi od 25. 11. 2026.]** |
| Nalog | prijavljeni član | `ahibizz.com/nalog` |
| Administracija | vlasnik platforme | `ahibizz.com/administracija` **[važi]** |
| CMS | vlasnik platforme, kasnije urednik | `ahibizz.com/sadrzaj` **[važi od 25. 11. 2026.]** |

## 2. Adrese i šta gdje ide

Jedna aplikacija, jedna baza, jedna adresa, tri prostora razdvojena putanjom: javni,
administracija i sadržaj. Vlasnik je 25. 11. 2026. odlučio da ostajemo na putanjama i da se
posebne poddomene ne uvode (vidi „Odluka o poddomenama” ispod). `www.ahibizz.com` preusmjerava
na `ahibizz.com`.

**`ahibizz.com` — javno i nalog [važi]**

- Početna `/pocetna`, pretraga `/pretraga`, djelatnost `/djelatnosti/[id]`, ljudi `/ljudi`, karta
  `/mapa`, Reels `/reels`, blog `/blog`, pomoć `/pomoc`.
- **Zatvoreno do otvaranja (odluka vlasnika od 29. 11. 2026., nakon što je aplikacija tog jutra
  bila otvorena):** dok se ne otvori, gost vidi samo predstavljanje: web početnu `/`, `/ekosistem`,
  `/zajednica` i `/investment` (s prijavom investitora), prijavu, registraciju, zaboravljenu i novu lozinku, privatnost, pravila
  zajednice, uputstvo za brisanje naloga, izbor jezika, pomoć s kontakt formom i `/uskoro`. Sve
  ostalo (početna imenika, pretraga, karta, Reels, blog, djelatnosti, ljudi, „O nama”, nalog,
  administracija) vodi na `/uskoro`. Na web početnoj glavno dugme je „Registruj se”, uz
  „Prijava”; nijedan link s nje ne vodi u zatvorenu stranicu. Otvorene stranice (prijava,
  registracija, pravni tekstovi, pomoć…) tada stoje u zaglavlju i podnožju web početne, bez
  menija, donje trake i linkova aplikacije. Ko se registruje i prijavi, ne
  ulazi u aplikaciju: sa svake stranice aplikacije ide na `/uskoro`, gdje piše „Nalog je
  napravljen. Javljamo ti emailom kad otvorimo.”, uz odjavu, izbor jezika i brisanje naloga. U
  aplikaciju ulazi samo administracija: odobren nalog s potvrđenim emailom koji ima ulogu
  administratora (`role='owner'`, to je i nalog „AhiBizz administracija”) ili oznaku osnivača
  (`founder`, lični nalog vlasnika nakon predaje administracije). Administracija se prijavljuje
  na `/prijava?administracija=1`; tamo vodi i „Prijava” na `/uskoro` kad je posjetilac krenuo na
  `/administracija` ili `/sadrzaj`. Instalirana aplikacija (`/?source=pwa`) i Play izdanje prate
  isto pravilo. Dan otvaranja nije upisan, pa nema odbrojavanja. Otvara se jednom izmjenom:
  `closedUntilOpening = false` u `src/lib/opening.ts` (nova verzija) ili postavka servera
  `AHIBIZZ_OPENING_AT=off` (bez nove verzije); upisan dan otvara sam u taj čas. Otvaranje nikome
  ne šalje poruku: javljanje registrovanima emailom je poseban, namjeran korak koji još nije
  napravljen. Pretprijavljenima je taj email već obećan (njihova obavijest kaže „Javit ćemo ti se
  emailom kada se otvori”), pa otvaranje nije gotovo dok im se ne pošalje; primaoci stoje u
  `preregistration_account`, a poruka mora reći da se ulazi kroz „Zaboravljena lozinka”.
- Adresa `/` (odluka vlasnika od 29. 11. 2026.): posjetilac bez prijave tu vidi web početnu
  (predstavljanje AhiBizza, sa svojim zaglavljem i podnožjem); prijavljeni, instalirana aplikacija
  (`/?source=pwa`) i Play izdanje tu vide početnu aplikacije. Odlučuje server na istoj adresi, bez
  preusmjeravanja. Početna aplikacije je za sve i na `/pocetna`; tamo vode „Uđi u AhiBizz” i
  „Početna” u meniju i donjoj traci. Dok je aplikacija zatvorena, početnu aplikacije na `/` vidi
  samo administracija; ostali koji bi je dobili idu na `/uskoro`, a gost u pregledniku i dalje
  vidi web početnu.
- Stranice uz web početnu, s istim zaglavljem i podnožjem: AHI ekosistem `/ekosistem`, AHI
  zajednica `/zajednica` i AHI Investment `/investment`. U Play izdanju nisu dostupne.
- **AHI Investment, prva faza (odluka vlasnika od 29. 11. 2026.):** javna stranica
  `/investment` s tri koraka, sedam modela i prijavom investitora (obrazac šalje na
  `/api/investment/applications`); ekran u aplikaciji `/ahi-investment`, do kojeg vode Meni i Moj profil, s
  dugmetom na `/investment#prijava`; lista prijava za administraciju na
  `/administracija/investitori` i jedna prijava na `/administracija/investitori/[id]`. Prijavu
  može poslati svako, s nalogom ili bez. Prijava nije ugovor ni obaveza; kroz AhiBizz se ne
  uplaćuje novac, ne šalju se biznis planovi ni dokumenti, i ova funkcija ne šalje nijedan email.
  Paket ili članstvo ne daju pravo na ulaganje, dobit ni finansiranje. U Play izdanju nema ni
  stranice, ni adrese obrasca, ni ekrana; red u Meniju i na profilu tamo piše „Uskoro” i ne vodi nikuda.
- Prijava `/prijava`, registracija `/registracija`, lozinka `/zaboravljena-lozinka`, `/nova-lozinka`.
- Nalog `/nalog` s odjeljcima: profil, djelatnosti, poruke, termini, sačuvano, postavke;
  `/nalog/obavijesti`, `/nalog/reels`.
- Pravne i pomoćne: `/o-nama`, `/privatnost`, `/pravila-zajednice`, `/prijavi-sadrzaj`,
  `/brisanje-naloga`, `/instaliraj`, `/podrzi`.

**Administracija, `/administracija` — rad s ljudima i djelatnostima [važi]**

- Danas (šta čeka odluku), članovi, djelatnosti, prijave i pravila, članarine i brojke, sistem.
  Raspored je u §8, a izvor svakog broja u `docs/ADMIN.md`.
- **Kartica člana `/administracija/clanovi/[id]` (crtež od 23. 12. 2026.):** na jednom mjestu ko je
  član, bilješke s podsjetnikom, šta je bilo s njim (historija), članarina i uplate, krediti,
  djelatnosti i nalog. Odatle ide poruka, produženje članarine i verifikacija. Bilješke vidi samo
  administracija; brišu se s nalogom.
- **Odgovor na pitanje iz Pomoći** piše se u „Prijave i pravila”: „Pošalji i zatvori” šalje ga
  članu na email i u obavijesti, a on ga čita na `/nalog/pitanja`.
- **Pretprijave `/administracija/pretprijave` (odluka vlasnika od 29. 11. 2026.):** uvoz
  pripremljene datoteke kojim svaka ranije pretprijavljena osoba dobija nalog i svoju djelatnost
  kao nacrt, zatim odvojeno slanje jednog emaila tim osobama, te brisanje jedne pretprijave na
  zahtjev. Tri koraka, svaki na vlastiti pritisak i uz potvrdu na stranici; ništa se ne
  pokreće samo. Ekran stoji pod Članovi. Stariji „uvoz prijava” (`/administracija/uvoz-prijava`) ostaje:
  on pravi samo djelatnosti pod administratorom i objavljuje ih.
- **Tačke na mapi `/administracija/tacke-na-mapi` (odluka vlasnika od 5. 12. 2026.):** objavljene
  djelatnosti koje imaju adresu, a nemaju tačku na mapi, traže se jedna po jedna u Googleovom geokoderu.
  Tačku dobija samo ona čija je adresa tačna (ulica i kućni broj; Google je nađe kao adresu
  ili zgradu, do kuće ili procijenjeno duž ulice, bez djelimičnog podudaranja, u navedenom
  gradu i državi; pravilo je u `src/lib/map-points.ts`); ostale se navode s
  razlogom i ne dobijaju ništa. Administrator može izostaviti pojedinu djelatnost i potvrđuje
  na stranici. Upis je isti kao administratorova izmjena djelatnosti (nova verzija, red
  `owner-update` u `directory_moderation_audit` s napomenom), samo u praznu tačku; bez emaila,
  obavijesti i oznaka. Bez migracije.

**Sadržaj (CMS), `/sadrzaj` — ono što posjetilac čita [važi]**

- Sve je na jednom ekranu, „Sadržaj” u meniju administracije: web stranica (uređivač), izgled
  početne `/sadrzaj/izgled`, baneri, blog `/sadrzaj/clanci`, pitanja i odgovori iz Pomoći
  `/sadrzaj/pitanja`, prijevodi `/sadrzaj/prijevodi`, Reels, recenzije, akcije `/sadrzaj/akcije`,
  Instagram i Facebook, emailovi. Kategorije `/sadrzaj/kategorije` stoje uz Djelatnosti. Stare
  adrese (`/administracija/blog`, `/administracija/izgled`,
  `/administracija?odjeljak=kategorije`) preusmjeravaju ovamo.
- Svaki tekst web stranice može se promijeniti i prevesti bez izdanja (tabela `content_text`,
  migracija 0135; kako radi, piše u `docs/I18N.md`). Pravila zajednice se tu ne mijenjaju, jer ih
  članovi prihvataju po verziji. Telefonska aplikacija i emailovi imaju svoje tekstove.

Odluka o poddomenama, 25. 11. 2026.: ostajemo na putanjama. `admin.ahibizz.com` i
`cms.ahibizz.com` su bili planirani, ali hosting kroz svoj panel služi samo cijele domene, a
pokušaj da se `admin.ahibizz.com` zakači odbijen je pri kreiranju DNS zone. Razdvajanje putanjom
daje isto: administracija i sadržaj su odvojeni prostori, oba samo za vlasnika, i svaka stranica i
radnja sama provjerava ulogu na serveru. Ako se poddomene ikad uvedu, treba podrška hostinga
(dodatna imena servera i certifikati), usmjeravanje po hostu i izmjena zaštite ulaza, koja gradi
jednu fiksnu adresu. Kolačić prijave se tada ne smije dijeliti preko cijele domene, jer
`prijava.ahibizz.com` i `api.ahibizz.com` vode na druge servere.

## 3. Gdje šta ide u kodu [važi]

| Mjesto | Šta tu živi | Šta tu ne smije |
|---|---|---|
| `src/app` | stranice i API rute; samo spajaju | pravila, SQL |
| `src/components` | ono što se vidi i klika | pristup bazi, tajne |
| `src/lib` | čista logika koju dijele server i preglednik: putanje, formati, prevodi | pristup bazi, mreža |
| `src/server` | pravila, provjera prava, SQL, email, push | React, CSS |
| `db/migrations` | numerisane izmjene baze | izmjena već primijenjene migracije |
| `tests` | provjere; `tests/integration` s pravim Postgresom | živa baza, pravi email |
| `scripts` | pokretanje, migracije, provjere izdanja | poslovna pravila |
| `docs` | odluke i uputstva | tajne, IBAN |

Lanac jednog zahtjeva je uvijek isti: **stranica ili API ruta → servis u `src/server` → baza**.
Stranica nikad ne piše SQL. Servis nikad ne vjeruje podatku iz preglednika: ulogu i vlasništvo čita
iz baze u istoj transakciji u kojoj mijenja podatke.

Nova cjelina dobija isti raspored: `src/lib/<ime>.ts` (tipovi i putanje),
`src/server/<ime>/service.ts` (pravila), `src/server/<ime>-http.ts` (ulaz i izlaz),
`src/app/api/<ime>/route.ts` (spoj), `src/components/<ime>/` (prikaz), `tests/<ime>.test.ts` i
`tests/integration/<ime>.test.mjs`.

## 4. Ko šta smije [važi]

| Uloga | Kako nastaje | Šta smije |
|---|---|---|
| Gost | bez prijave | gleda javno; dok je aplikacija zatvorena do otvaranja, samo predstavljanje, prijavu i registraciju |
| Član na čekanju | nalog napravljen prije 6. 12. 2026. koji još čeka odobrenje | ništa dok ga vlasnik ne odobri |
| Član | registracija i potvrđen email (preko Googlea email potvrđuje Google) | profil, djelatnosti, poruke, termini, recenzije; dok je aplikacija zatvorena do otvaranja, vidi samo „Uskoro otvaramo” |
| Inspektor | administracija označi odobren lični nalog s potvrđenim emailom i dodijeli mu gradove ili područja (1 do 10) | prima zadatke nenajavljene provjere i šalje nalaz (potvrđen prekršaj ili sve u redu, šta je vidio, datum posjete, do 4 slike); ne vidi ko je prijavio ni samu prijavu, ne vidi opomene i ne daje ih **[važi od 30. 11. 2026., server; ekrani u sljedećem koraku]** |
| Vlasnik platforme | postavlja se pri pokretanju | sve iz administracije i CMS-a |

- Od 6. 12. 2026. (odluka vlasnika) nalog je aktivan čim je email potvrđen, i onaj preko Googlea;
  ručnog odobrenja više nema. Administracija nove naloge pregleda poslije i suspenduje onaj koji
  nije stvaran (`src/server/auth/service.ts`). Stanje „na čekanju” ostaje samo za naloge koji su
  čekali prije tog dana.
- Djelatnost ide: nacrt → na pregledu → objavljena. Izmjena objavljene djelatnosti opet ide na
  pregled; dok čeka, vidi se stara verzija.
- Paket ili plaćanje nikad ne daje značku provjerenog identiteta ni Halal značku.
- **Opomene (odluka vlasnika od 30. 11. 2026., migracija 0071):** djelatnost koja krši AHI
  pravila može prijaviti svako, i gost (gost ne ostavlja ni ime ni email). Administracija šalje
  inspektora nenajavljeno; opomenu daje samo administracija, s pravilom (Islamski principi,
  Zabranjeno u ponudi, Standard za meso, Lažna recenzija, Netačni podaci, Drugo), onim što je
  utvrđeno i izvorom (Inspektor ili Administracija). Opomene se broje po djelatnosti i ne
  ističu: treća suspenduje samo tu djelatnost (ostaje nacrt, ne vidi se nigdje javno i ne može
  se objaviti), a nalog i ostale djelatnosti ostaju. Ako se kršenja nastave, administracija
  posebnom, ručnom radnjom suspenduje cijeli nalog, s razlogom. Ukidanje suspenzije djelatnosti
  i povlačenje opomene nisu odlučeni; specifikacija je `docs/OPOMENE-I-RECENZIJE.md`.
- Administracija mijenja sve podatke tuđe djelatnosti (odluka vlasnika od 23. 12. 2026.): profil,
  slike, radno vrijeme, jelovnik, smještaj, vozila, termine, akcije, vlasnika i oznake „Vlasnica je
  sestra” i „Usluga samo za žene”. Oznake i jelovnik ostaju u Dnevniku odluka kao `side-update`
  (migracija 0136), jer ne prave novu verziju djelatnosti.
- Kad administracija sakrije, vrati ili izbriše tuđu djelatnost, to ostaje u Dnevniku odluka, a
  vlasnik dobija email „business-by-administration” (migracija 0137). U Dnevniku su i promjena
  vlasnika i recenzija sakrivena izvan prijave.
- Administracija članu ispravlja ime, a email samo dok ga niko nije potvrdio: potvrđena adresa je
  ključ naloga. Na novu adresu odmah ide link za potvrdu. Suspenzija odobrenog naloga uvijek traži
  razlog koji osoba dobija emailom, i s kartice člana.
- Oznaku „Vlasnica je sestra” (`directory_business.sister_led`) uključuje vlasnik djelatnosti ili
  administracija, koja je može ukloniti i na arhiviranoj djelatnosti. Ne daje je paket, promocija,
  pregled izmjena ni verifikacija; gasi se kad djelatnost promijeni vlasnika (okidač u migraciji
  0066) i kad se djelatnost ukloni.
- „Pogodnosti za sestre” (`auth_account_preferences.sisters_benefits`) samo prikazuju opcije.
  Ko smije pisati kome u ličnim porukama odlučuje server: `message_policy` primaoca i red
  „allowed” u `message_permission` (funkcija `message_contact_allowed`). Blokada vrijedi iznad
  toga. Poruke djelatnosti nisu obuhvaćene.
- „Samo žensko osoblje” je obećanje vlasnika, ne provjera: baza ne prima takav termin bez
  odabrane osobe koja je u tom trenutku označena kao žena (`booking_entry.women_only`,
  `staff_id`, `staff_name`, `staff_woman`).

## 5. Kako se spaja

- **Prijava:** better-auth, sesija u bazi, kolačić. Email i lozinka ili Google. Ograničenje pokušaja
  po adresi i po emailu.
- **Poruke i obavijesti:** poruka ili promjena termina upisuje red u aktivnosti naloga; pozadinski
  posao iz toga šalje push. Email ide samo za potvrdu adrese, lozinku, odobrenje naloga,
  promjene termina, pretprijave, otvaranje i naloge koji čekaju odobrenje, te (od 30. 11. 2026.,
  red `moderation_mail`) vlasniku za svaku opomenu i za suspenziju djelatnosti, nalogu za
  suspenziju naloga (s razlogom) i inspektoru za novi zadatak (bez prijave i bez toga ko ju je
  poslao). Prijava djelatnosti ne šalje email. Od migracije 0072 isti red šalje i gostu bez naloga
  link za potvrdu recenzije (na adresu koju je upisao, ne na nalog) i autoru recenzije email kad je
  administracija ukloni, s razlogom.
- **Slike i video:** u bazi, smanjeni pri uploadu. Javne slike preglednik čuva 30 dana jer adresa
  nosi verziju. Reel traje 24 sata i onda se briše.
- **Pozadinski poslovi:** push, istek Reelsa, email odobrenja i emailovi opomena rade u istom
  procesu kao stranice.
  Zato aplikacija radi kao jedna kopija dok se ovo ne razdvoji.
- **Nadzor (od 23. 12. 2026., migracija 0132):** server jednom u minuti provjeri svaki pozadinski
  posao, slanje emaila i obavijesti i svoje odgovore. Kad nešto stane ili kad uplata bude zadržana,
  administracija dobije zvonce, push i email, jednom dnevno po kvaru. Šta radi, šta ne radi i greške
  u zadnjih 30 dana piše na `/administracija/stanje` (Sistem). Ekran koji pukne u
  pregledniku ili u aplikaciji sam se javi serveru, bez podatka ko ga je gledao. Email koji se ne
  može poslati pokušava se oko sedam dana, a ne više 20 sati.
- **Jezici:** bosanski je izvor; engleski, njemački, arapski (zdesna nalijevo) i turski su prevodi u
  `src/lib/i18n`. Svaki tekst postoji na jednom mjestu sa sva četiri prevoda.

## 6. Kako reaguje

- **Klik:** odmah traka napretka na vrhu; stranica otvorena u zadnjih 30 sekundi vraća se bez
  čekanja.
- **Čekanje:** kostur liste samo na pretrazi i Reelsima; drugdje traka.
- **Prazno:** rečenica šta ovdje ide i jedno dugme za sljedeći korak.
- **Greška:** kratka poruka na jeziku korisnika i šta može uraditi. Server nikad ne vraća detalje
  baze ni interne poruke.
- **Bez prava:** gost ide na prijavu i poslije nje nazad gdje je krenuo; član bez prava ide na
  svoj nalog. Dok je aplikacija zatvorena do otvaranja, i gost i član sa stranica aplikacije idu
  na `/uskoro`.
- **Upis:** svaka izmjena nosi verziju koju je korisnik vidio. Ako je neko drugi u međuvremenu
  mijenjao, upis se odbija i traži osvježenje, umjesto da pregazi tuđu izmjenu.

## 7. Podaci

- Jedna PostgreSQL baza. Izmjene samo kroz numerisane migracije.
- Finansijski zapisi, potvrde o brisanju naloga i historija odluka ne mogu se mijenjati ni brisati
  iz aplikacije.
- Brisanje naloga na zahtjev anonimizira nalog i čuva potvrdu.
- Migracija 0066 (pogodnosti za sestre): `booking_staff` (osoblje djelatnosti; jedan kalendar po
  djelatnosti ostaje), kopija odabrane osobe na terminu, `message_permission` (jedan red je ili
  zahtjev bez teksta ili dozvola; odbijanje i uklanjanje brišu red). Osoba skinuta s liste osoblja
  briše se odmah (nema neaktivnih redova); ime ostaje samo kao kopija na već traženim terminima.
  Brisanje djelatnosti briše njeno osoblje; brisanje naloga briše dozvole i zahtjeve na obje strane, osoblje uklonjenih
  djelatnosti i želju „samo žensko osoblje” s termina te osobe.
- Prijem prijave investitora (`src/server/investment/applications.ts`): 5 slanja na sat po email
  adresi; zajednička granica je dnevna, 200 sačuvanih prijava u 24 sata, i broji se samo kad se
  red zaista upiše; po klijentu 10 na sat tek kad ingress čuvar smije javljati IP. Provjera polja
  broji znakove kao tabela (`char_length`), a email adresa je samo ASCII, pa ono što prođe
  provjeru ne može pasti na ograničenju tabele. Administracija prijavu nalazi po tačnoj email
  adresi (`find`), preko akcije na serveru, bez adrese u URL-u.
- Migracija 0067 (AHI Investment, prva faza): `investor_application` drži prijave investitora
  (ime, email, telefon, grad, okvirni iznos, modeli, vrijeme saglasnosti, stanje, bilješka
  administracije, ko je i kad zadnji mijenjao). Prijava nije vezana za nalog, pa je brisanje
  naloga ne dira; administracija je briše na zahtjev, trajno. U tabeli nema novca ni dokumenata.
- Migracija 0068 (pretprijave): `preregistration_account` (jedan red po nalogu koji je uvoz
  dotakao: ko i kad, je li nalog napravio uvoz, smije li obavijest, kad je poslana) i
  `preregistration_record` (jedan red po zapisu datoteke: ID ranije prijave, nalog, djelatnost).
  Ime, adresa i djelatnost stoje gdje i svima drugima. Uvezen nalog: obična uloga, bez lozinke,
  email nepotvrđen, `approval='pending'`. Uvezena djelatnost: `status='draft'`, stanje sačuvane
  a neposlane djelatnosti; javno je nema. Ponovljen uvoz iste datoteke ne pravi ništa: zapis se
  prepoznaje po ID-ju ranije prijave, nalog po email adresi, djelatnost po nazivu kod tog naloga.
  Dva pravila imenika uvoz preskače, i samo on: nacrt dobija i nalog koji još nije odobren, i
  nacrti se ne broje u ograničenje paketa (osoba s dvije pretprijavljene djelatnosti dobija dva
  nacrta na Basicu; novu djelatnost ne može dodati, a koji nacrt se objavljuje ili da li dobija
  veći paket odlučuje administracija pri pregledu). Uvoz ne pokreće besplatnu godinu ni bilo
  koji rok. Osoba ulazi kroz „Zaboravljena lozinka”: postavljanje lozinke linkom potvrđuje
  adresu samo nalogu koji je napravio uvoz; odobrenje ostaje ručno. Ako se takva osoba umjesto
  toga ponovo registruje svojom adresom, dobija isti email za postavljanje lozinke. Nalog koji je
  s tom adresom već postojao dobija nacrt samo ako mu je adresa potvrđena; nepotvrđen nalog može
  biti tuđi, pa takav zapis zaustavlja datoteku. Od uvoza 0076 (5. 12. 2026.) uvoz pravi nalog
  koji je odobren i s potvrđenim emailom, a postojeći nalog koji je čekao odobrava.
- Migracija 0069 (dva emaila od 30. 11. 2026.): `opening_mail` (jedan red po nalogu koji je
  akcija „AhiBizz je otvoren” uzela: identitet poruke, kad je prvi put uzet, zadnji pokušaj,
  neuspjesi, kad je poslano), `approval_review_mail` (po nalogu administracije: kad je zadnji
  put dobio email o nalozima koji čekaju, zadnji pokušaj, neuspjesi) i
  `approval_review_notice` (koji nalog je kojem primaocu već imenovan). Imena i adrese ostaju u
  `auth_user`. Ko dobija koji oblik emaila o otvaranju: `src/lib/opening-mail.ts`
  (`openingMailVariant`). Email o otvaranju server odbija dok je aplikacija zatvorena
  (`APP_CLOSED`); nalozi napravljeni poslije prvog slanja ga ne dobijaju. Email administraciji:
  najviše jedan na 10 minuta po primaocu, do 20 imena, nalozi iz uvoza se ne imenuju.
- Migracija 0071 (opomene i inspekcija, 30. 11. 2026.): `inspector` i `inspector_area` (ko je
  inspektor, ko ga je označio, njegova područja), `business_report` (prijava djelatnosti: pravilo,
  opis, član koji je prijavio ili oznaka gosta; o gostu se ništa ne čuva), `inspection` i
  `inspection_image` (zadatak inspektoru i njegov nalaz; slike se ne mijenjaju kad je nalaz
  poslan), `business_warning` i `business_warning_image` (opomena 1 do 3 po djelatnosti; nikad
  se ne mijenja ni briše), `business_suspension` (treća opomena; čuva prethodno stanje za
  kasnije odlučeno ukidanje), kolone `directory_business.suspended_at/suspended_by` (suspendovana
  djelatnost je uvijek nacrt ili arhivirana, pa je nema ni u jednom javnom čitanju),
  `account_suspension` (razlog ručne suspenzije naloga; sama suspenzija je i dalje
  `auth_user.approval`) i `moderation_mail` (red emailova; tekst se čita iz odluka pri slanju).
  Treću opomenu i suspenziju baza upisuje u istoj transakciji. Brisanje naloga briše oznaku
  inspektora, emailove tog naloga i ime člana na njegovim prijavama; opomene, zadaci i
  suspenzije ostaju kao historija odluka. Podrška dobija temu „Opomena” (vlasnikovo „Piši
  podršci”).
- Backup prije svakog izdanja; čuva se 30 dana.

## 8. Navigacija — jedan model [važi od 15. 12. 2026.]

Vlasnik je 15. 12. 2026. odobrio crtež „Meni prijedlog” (svijetla i tamna tema). Svaka stavka
postoji na jednom mjestu; ako je u donjoj traci, nije i u listi. Adrese se ne mijenjaju.

- **Donja traka na telefonu:** Početna · Ljudi · ikona aplikacije u sredini za Djelatnosti ·
  Poruke · Moj profil (iPhone izgled, vlasnik 14. 12. 2026.; `src/lib/header-navigation.ts`).
  Traka se prikazuje i gostu; Poruke i Moj profil ga vode na prijavu. Nalog administracije ima
  svoju traku: Početna · Djelatnosti · Administracija · Sadržaj · Postavke. Pretraga djelatnosti
  se svuda zove „Djelatnosti” (traka, zaglavlje, ekrani).
- **Zaglavlje na telefonu:** član vidi logo i zvono (obavijesti), bez ☰. Gost i nalog
  administracije imaju ☰ koji otvara `/meni`. Ekrani administracije nemaju ni zaglavlje ni
  podnožje stranice, nego svoj meni.
- **Moj profil (`/nalog`) je na telefonu jedino središte člana**, redom: kartica članarine (uredi
  profil, kartica) → sljedeći termin (ako ga ima) → Moje djelatnosti (djelatnosti, „Objavi”, kartica
  „Danas u mojoj djelatnosti”; bez djelatnosti samo „Objavi djelatnost”, uz „Besplatno 12 mjeseci
  uz Basic” samo kad nalog ima taj besplatni rok) → Moj AhiBizz (Termini, Sačuvano, Prijatelji,
  Obavijesti, Bedževi) → Poslovanje, samo s djelatnošću (Moji reels, Analitika, Marketing,
  Sponzorisano) → Članarina (Moja članarina, Ahi krediti) → Uloge, samo ako ih nalog ima
  (Inspekcija, Administracija ili Ulaz u administraciju, Ko vodi administraciju) → AhiBizz
  (Mapa svijeta, Reels, Blog, AHI zajednica, AHI Investment) → Pomoć i pravila (Pomoć i kontakt,
  O AhiBizzu, Pravila zajednice, Privatnost, Instaliraj aplikaciju, Doniraj) → Nalog (Postavke,
  Prebaci nalog) → Odjava. Poruke su u traci; brisanje naloga je u Postavkama. Brojevi na
  profilu su stvarni, nikad izmišljeni.
- **Profil člana s djelatnošću (crteži od 23. 12. 2026., telefon i računar):** glava (osnivač
  Diamond, ostali kartica u boji članarine) i tri činjenice, pa četiri taba: Djelatnosti ·
  Analitika · Isticanje · Reels. Ispod taba Djelatnosti stoje liste; na računaru su glava i liste
  uvijek lijevo, pored tabova, i tu nema bočnog menija. Sve što je imao raniji raspored ostaje
  dostupno iz tih lista. Član bez djelatnosti ima raspored opisan iznad.
- **Postavke** drže samo postavke naloga, nikad mjesta, redom kao u Play aplikaciji (od 25. 12. 2026): Izgled →
  Račun (Lični podaci, Lozinka, Google nalog, Jezik, Verifikacija) → Obavijesti → Privatnost i
  sigurnost (Vidljivost, Pogodnosti za sestre, Ko ti može pisati, Blokirani korisnici, Aktivne
  prijave, Preuzmi svoje podatke) → Pomoć i pravila → Brisanje
  naloga, samo i crveno na dnu. Odjava je na dnu Mog profila (na računaru u meniju naloga), ne u
  Postavkama.
- **`/meni` je samo za gosta i nalog administracije.** Gost: „Prijavi se” na vrhu → AhiBizz →
  Pomoć i pravila → Jezik i izgled. Nalog administracije: nalog, Prebaci nalog, AhiBizz, Pomoć i
  pravila, Jezik, Odjava (Administracija, Sadržaj i Postavke su u njegovoj traci). Prijavljenog
  člana server s `/meni` šalje na `/nalog` (vrata otvaranja ostaju prvi korak).
- **Zaglavlje na računaru** (od 1000 px, crtež od 23. 12. 2026.): logo · Početna · Djelatnosti ·
  Mapa · Reels, isto za gosta i člana. Desno član ima „Objavi djelatnost”, zvono s oznakom
  nepročitanog i svoje inicijale, a gost izbor mjesta (od 1400 px), „Prijava”, „Napravi nalog”,
  temu i ☰. Inicijali otvaraju meni naloga: Pregled, Moje djelatnosti, Poruke (s brojem
  nepročitanih), Termini, Sačuvano, Inspekcija ako je nalog ima, Obavijesti, Postavke, Ulaz u
  administraciju za osnivača, Prebaci nalog, Dodaj djelatnost, Novi reel, zatim Istraži AhiBizz,
  Pomoć i pravila, Jezik, Izgled i Odjavi se. Bez donje trake.
- **Nalog člana na računaru:** uz svaku njegovu stranicu stoji isti bočni meni. Pregled · Poruke ·
  Termini i rezervacije; Posao: Moje djelatnosti · Istakni se · Statistika · Članarina i krediti;
  Lično: Moj profil · Sačuvano · Prijatelji · Postavke. Koja stranica pripada kojoj stavci piše na
  jednom mjestu (`src/lib/account-navigation.ts`). „Posao” vidi i ko nema djelatnost, jer je tu
  objavljuje; stavka čiju stranicu nalog ne može otvoriti ne stoji u meniju.
- **Pregled (`/nalog` na računaru):** brojevi ove sedmice, „Čeka tebe” (najnovija nepročitana
  poruka, zahtjevi za termin, nove recenzije bez odgovora) i djelatnosti sa svojim stanjem. Bez
  djelatnosti nema brojeva, samo poruke, termini, sačuvano i „Objavi djelatnost”. Članska kartica
  i Bedževi su u Mom profilu; Najam i smještaj, „Danas u mojoj djelatnosti” i sljedeći termin u
  Terminima i rezervacijama.
- **Moje djelatnosti (na računaru):** Objavljene · Nacrti (tu su i one na pregledu i suspendovane) ·
  Arhivirane, svaka sa stanjem i pregledima ove sedmice. „Uredi” otvara uređivanje, a sve ostalo za
  tu djelatnost stoji iza „…” u njenom redu. Ispod je ono što vrijedi za sve djelatnosti.
- **Članarina i krediti (na računaru):** isti naslov nad tri dijela: Članarina (`/naplata`), Ahi
  krediti (`/naplata/krediti`) i Računi (`/naplata?odjeljak=racuni`). Na telefonu ostaju „Moja
  članarina”, s računima na istom ekranu, i „Ahi krediti”.
- **Stranica djelatnosti na telefonu:** bez zaglavlja; preko fotografije su nazad, podijeli,
  sačuvaj i opcije. Na računaru zaglavlje ostaje.
- **Web početna (`/`, `/ekosistem`, `/zajednica`, `/investment`) ima svoj meni**, urađeno
  29. 11. 2026. po crtežu: Šta je AhiBizz · Za vlasnike · Paketi · Pitanja (dijelovi same web
  početne) · AHI ekosistem · AHI zajednica · AHI Investment, te „Prijava” i „Uđi u AhiBizz”. Na telefonu se meni otvara dugmetom.
  Dok je aplikacija zatvorena do otvaranja, umjesto „Uđi u AhiBizz” stoji „Registruj se”.
  Zaglavlje, donja traka i podnožje aplikacije se tu ne prikazuju.
- **Administracija i sadržaj imaju jedan okvir i jedan meni** (`src/lib/admin-navigation.ts`,
  crteži od 23. 12. 2026.): Danas · Članovi (Svi članovi, Pretprijave, Investitori) · Djelatnosti
  (Spisak, Kategorije, Mapa i lokacije, Istaknuto na početnoj, Uvoz) · Prijave i pravila (Čeka,
  Opomene, Recenzije, Inspektori, Dnevnik odluka) · Pošta (Primljeno, Poslano, Nacrti, Šabloni;
  crteži odobreni 26. 12. 2026.) · Članarine i brojke (Članarine, Krediti i
  uplate, Plaćena mjesta, Statistika) · Sadržaj · Sistem. Uz stavku stoji broj onoga što čeka
  odluku. Na računaru je meni sa strane; na telefonu je traka Danas · Članovi · Djelatnosti ·
  Prijave · Više, a „Više” drži ostale četiri stavke, Pretprijave, Investitore, izlaz na AhiBizz i
  Prebaci nalog. Dijelovi stavke su dugmad ispod naslova; stranica ispod njih vodi nazad na spisak
  kako je ostavljen (isti filter, pretraga i strana). Stare adrese i dalje otvaraju svoje mjesto.

## 9. Izdanje [važi]

Grana → PR u `integration/ahibizz` → CI (provjere, testovi s pravom bazom, proba produkcijske
slike) → spajanje tek kad CI prođe → backup → izdanje u `ahibizz-deploy` → Redeploy → provjera
zdravlja i same izmjene uživo.

## 10. Šta je odloženo

- Isticanje i oglasni prostor: stari model je uklonjen 25. 11. 2026.; novi se tek dogovara.
- Razvojni fond i njegov pravni model: poslije osnovne aplikacije. Vlasnik je 29. 11. 2026.
  pokrenuo samo prvu fazu AHI Investmenta: javnu stranicu, prijavu investitora i listu prijava u
  administraciji. I dalje je odloženo sve što nosi novac ili obavezu: uplate i isplate, ugovori
  i potpisivanje, biznis planovi i dokumenti, pozajmice, prikupljanje kapitala i način na koji
  će AHI zajednica finansirati podršku poduzetnicima (objavljuje se kad bude pravno uređen).
- Rezervacije stolova, Facebook prijava, Wise: ne rade se dok vlasnik ne zatraži.
- Probno okruženje s vlastitom bazom: potrebno, još ne postoji.

## 11. Redoslijed do puštanja

1. Očistiti probne podatke. Urađeno 25. 11. 2026.; vidi `docs/handover/OBRISANO.md`.
2. Prebaciti `ahibizz.com` na OctaDeploy; email ostaje na starom serveru. Urađeno
   25. 11. 2026.; vidi `docs/handover/OPERACIJE.md`.
3. Odvojiti administraciju i sadržaj. Urađeno 25. 11. 2026. putanjama `/administracija` i
   `/sadrzaj`; poddomene se ne uvode (dio 2).
4. Nova navigacija po dijelu 8.
5. Zajedničke komponente (dugme, kartica, polje, lista) i prelazak ekrana na njih.
6. Pregled koda po cjelinama: prijava, djelatnosti, poruke, termini, Reels, administracija.
7. Probno okruženje.
8. Pred puštanje: SEO (sitemap, robots, opisi), pravni tekstovi, provjera emaila s nove domene.
