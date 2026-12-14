# AhiBizz — definicija aplikacije

Stanje na 25. 11. 2026. Ovaj dokument kaže gdje šta živi, kako se dijelovi spajaju i kako se
aplikacija ponaša. Svaka nova izmjena mora se uklopiti u njega; ako ne može, prvo se mijenja ovaj
dokument, pa tek onda kod.

Oznake: **[važi]** je već tako u kodu, **[cilj]** je dogovoreno ali još nije izgrađeno.

## 1. Šta je AhiBizz

Imenik djelatnosti s ljudima iza njih: posjetilac traži uslugu, vidi djelatnost, piše joj ili
zakazuje termin. Vlasnik djelatnosti uređuje svoj profil, odgovara na poruke i vodi termine.
Vlasnik platforme odobrava naloge i sadržaj.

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
  `/api/investment/applications`); ekran u aplikaciji `/ahi-investment`, do kojeg vodi Meni, s
  dugmetom na `/investment#prijava`; lista prijava za administraciju na
  `/administracija/investitori` i jedna prijava na `/administracija/investitori/[id]`. Prijavu
  može poslati svako, s nalogom ili bez. Prijava nije ugovor ni obaveza; kroz AhiBizz se ne
  uplaćuje novac, ne šalju se biznis planovi ni dokumenti, i ova funkcija ne šalje nijedan email.
  Paket ili članstvo ne daju pravo na ulaganje, dobit ni finansiranje. U Play izdanju nema ni
  stranice, ni adrese obrasca, ni ekrana; red u Meniju tamo piše „Uskoro” i ne vodi nikuda.
- Prijava `/prijava`, registracija `/registracija`, lozinka `/zaboravljena-lozinka`, `/nova-lozinka`.
- Nalog `/nalog` s odjeljcima: profil, djelatnosti, poruke, termini, sačuvano, postavke;
  `/nalog/obavijesti`, `/nalog/reels`. Jedan termin, najam ili boravak ima svoj ekran na
  `/nalog/termini/{usluga|najam|boravak}/{id}` (otvara se s kartice u Terminima); vidi ga samo
  osoba koja je zahtjev poslala.
- **Liste u Sačuvanom (odluka vlasnika od 11. 12. 2026.):** u odjeljku sačuvano
  (`/nalog?odjeljak=sacuvani`) korisnik sam pravi liste, kao Airbnbove liste želja. Jedna lista
  se otvara na istoj adresi s `&lista=<id liste>`, pa je dugme nazad zatvara. Srce na kartici
  djelatnosti otvara list „Sačuvaj u listu”; djelatnost je u najviše jednoj listi naloga. Liste
  su privatne: vidi ih i mijenja samo vlasnik naloga. Dijeljenje i javne liste se ne grade.
  Gost nema liste i srce ga vodi na prijavu. Liste čita i piše `/api/saved-lists`.
- Pravne i pomoćne: `/o-nama`, `/privatnost`, `/pravila-zajednice`, `/prijavi-sadrzaj`,
  `/brisanje-naloga`, `/instaliraj`, `/podrzi`.

**Administracija, `/administracija` — rad s ljudima i djelatnostima [važi]**

- Danas (šta čeka odluku), odobrenja naloga, pregled djelatnosti prije objave, nalozi,
  djelatnosti, recenzije, zahtjevi i prijave, moderacija Reelsa, verifikacija profila,
  poslani emailovi, uvoz prijava, lokacije.
- **Pretprijave `/administracija/pretprijave` (odluka vlasnika od 29. 11. 2026.):** uvoz
  pripremljene datoteke kojim svaka ranije pretprijavljena osoba dobija nalog i svoju djelatnost
  kao nacrt, zatim odvojeno slanje jednog emaila tim osobama, te brisanje jedne pretprijave na
  zahtjev. Tri koraka, svaki na vlastiti pritisak i uz potvrdu na stranici; ništa se ne
  pokreće samo. Do ekrana vodi red „Pretprijave” na početnoj administracije i link uz „Uvezi
  prijave” među djelatnostima. Stariji „uvoz prijava” (`/administracija/uvoz-prijava`) ostaje:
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
- **Izdate opomene `/administracija/opomene/izdate` (odluka vlasnika od 11. 12. 2026.):** sve
  date opomene, najnovije prve, po 30 na stranici: djelatnost i vlasnik kojem je data, koja je po
  redu od tri, pravilo, ko je utvrdio i datum, uz pretragu po nazivu djelatnosti ili imenu
  vlasnika. Na računaru se opomena otvara u bočnom panelu uz tabelu, na telefonu kao list, s
  vezom na sve opomene tog naloga. Stranica samo čita postojeću tabelu `business_warning` (bez
  migracije), ništa ne daje i ne mijenja, i vidi je samo administracija, kao ostale stranice
  opomena. Stoji u podkarticama Opomena i u Meniju.
- **Nova opomena bez djelatnosti `/administracija/opomene/nova` (odluka vlasnika od 11. 12.
  2026.):** prvo se bira objavljena djelatnost: kolone Djelatnost, Vlasnik i „{n} od 3”,
  pretraga po nazivu, gradu ili imenu vlasnika, po 30 na stranici. Red otvara postojeći ekran
  nove opomene za tu djelatnost, koji pod naslovom piše ime vlasnika. Lista je administracijino
  čitanje (`/api/admin/moderation/businesses`) objavljenih djelatnosti koje nisu suspendovane i
  ne pripadaju administraciji; pravila opomena i ono što se upisuje ostaju ista. Adresa s
  nalazom ili prijavom i dalje mora navesti djelatnost.
- **Podaci koje server šalje samo administraciji (odluka vlasnika od 11. 12. 2026., „DA”):**
  samo čitanja postojećih podataka, bez migracije i bez novih upisa. Opomene naloga pokazuju
  email i članarinu vlasnika, a opomena u panelu i fotografije dokaza. Sponzorisano
  (`/administracija/sponzorisano`) ima pilule Čeka odobrenje, Odobreni i Odbijeni s brojem:
  odobren je baner koji je potvrdio neko drugi osim vlasnika, a odbijen onaj koji je otkazan
  prije prikaza i čija je slika obrisana odbijanjem (baner koji je čekao pa otkazan jer djelatnost
  više nije javna se ne broji kao odbijen); po 30 na stranici. Kategorije (`/sadrzaj/kategorije`)
  pod svakom glavnom kategorijom pišu broj djelatnosti koje javna pretraga nađe u njoj. Svako
  čitanje provjerava administraciju na serveru; email i ime vlasnika se ne prikazuju nigdje
  izvan administracije (`docs/handover/PRIVATNOST.md`). Uređivač naslovne ostaje kakav jest
  („OSTAJE”): bez teme po dijelu, bez „Meke sive” i bez vlastitog teksta po dijelu.

**Sadržaj (CMS), `/sadrzaj` — ono što posjetilac čita [važi]**

- Pregled `/sadrzaj`, članci `/sadrzaj/clanci`, izgled početne `/sadrzaj/izgled`, kategorije
  `/sadrzaj/kategorije`. Pregled izgleda `/sadrzaj/izgled?prikaz=pregled` (peta verzija, 11. 12.
  2026.) samo prikazuje sačuvani radni nacrt uz trenutno objavljeni izgled, u svijetloj ili
  tamnoj temi; ništa ne sprema. Stare adrese (`/administracija/blog`, `/administracija/izgled`,
  `/administracija?odjeljak=kategorije`) preusmjeravaju ovamo.
- Tekstovi centra za pomoć su još u kodu i nemaju uređivač.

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
| Član na čekanju | registracija i potvrđen email | ništa dok ga vlasnik ne odobri |
| Član | vlasnik platforme ga odobri | profil, djelatnosti, poruke, termini, recenzije; dok je aplikacija zatvorena do otvaranja, vidi samo „Uskoro otvaramo” |
| Inspektor | administracija označi odobren lični nalog s potvrđenim emailom i dodijeli mu gradove ili područja (1 do 10) | prima zadatke nenajavljene provjere i šalje nalaz (potvrđen prekršaj ili sve u redu, šta je vidio, datum posjete, do 4 slike); ne vidi ko je prijavio ni samu prijavu, ne vidi opomene i ne daje ih **[važi od 30. 11. 2026., server; ekrani u sljedećem koraku]** |
| Vlasnik platforme | postavlja se pri pokretanju | sve iz administracije i CMS-a |

- Svaki nalog, i onaj preko Googlea, čeka ručno odobrenje.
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
- Oznaku „Vodi sestra” (`directory_business.sister_led`) uključuje samo vlasnik djelatnosti, a
  administracija je može ukloniti, i na arhiviranoj djelatnosti. Ne daje je paket, promocija,
  pregled izmjena ni verifikacija; gasi se kad djelatnost promijeni vlasnika (okidač u migraciji
  0066) i kad se djelatnost ukloni.
- „Pogodnosti za sestre” (`auth_account_preferences.sisters_benefits`) samo prikazuju opcije
  pretrage i termina. Izbor „Ko ti može pisati” ima svaki nalog u Privatnosti i vidi se uvijek,
  s prekidačem ili bez njega (vlasnikova odluka 11. 12. 2026.). Ko smije pisati kome u ličnim porukama odlučuje server: `message_policy` primaoca i red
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
  biti tuđi, pa takav zapis zaustavlja datoteku.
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
- Migracija 0092 (liste u Sačuvanom, odluka vlasnika od 11. 12. 2026.): `saved_list` (nalog,
  naziv do 50 znakova, kad je napravljena i zadnji put mijenjana) i `saved_list_item` (lista,
  nalog, djelatnost, kad je dodana). Djelatnost je u najviše jednoj listi istog naloga, i u
  listi je samo dok je sačuvana (`business_favorite.saved`): uklanjanje srca je skida i iz liste,
  a dodati se može samo sačuvana i javno vidljiva djelatnost. Tehnička granica protiv punjenja
  baze, ne pravilo članarine: 50 lista po nalogu i 200 djelatnosti po listi (baza je drži i
  sama). Brisanje liste briše njene stavke, a djelatnosti ostaju sačuvane. Brisanje naloga
  briše njegove liste (`erase_account_content`); trajno uklanjanje djelatnosti briše njene
  stavke iz svih lista (`erase_business_content`). Liste idu u „Preuzmi svoje podatke” (dio
  „Sačuvano”). Server: `src/server/saved-lists.ts`; svako čitanje i pisanje traži nalog i
  vlastitu listu, pa tuđa lista izgleda kao da ne postoji (404).
- Migracija 0093 (redoslijed galerije, odluka vlasnika od 12. 12. 2026.): `directory_business`
  dobija `gallery_order`, popis mjesta galerije (1 do 8, bez ponavljanja; baza to provjerava)
  redom kojim ih je vlasnik složio. Fotografija ne mijenja svoje mjesto, jer ga koriste sobe,
  vozila i adresa slike; mjesto koje popis ne navodi dolazi poslije navedenih, po svom broju.
  Popis je na početku prazan, pa se nijedna galerija ne mijenja dok je vlasnik ne složi. Red
  mijenjaju vlasnik djelatnosti i administracija (`PUT /api/business-media/mine/{id}/order`, uz
  verziju djelatnosti); promjena važi odmah i podiže verziju djelatnosti, a u historiju slika se
  ne upisuje. Pravila: `src/lib/gallery-order.ts`; server: `src/server/business-media/service.ts`.
- Migracija 0096 (fotografija u poruci i oznaka „Pročitano”, odluka vlasnika od 12. 12. 2026.):
  `message_image` (razgovor, pošiljalac, poruka, širina i visina, obrađena fotografija i njena
  mala kopija kao bajtovi u bazi). Uz poruku ide najviše jedna fotografija, a poruka smije biti
  bez teksta samo kad je ima. Server prima JPEG, PNG ili WebP do 4 MB i čuva samo WebP do
  1600 × 1200 bez podataka iz datoteke (uređaj, vrijeme, lokacija). Fotografiju čitaju samo dvije
  strane razgovora, uz prijavu, na `/api/messaging/threads/{razgovor}/images/{slika}`; za sve
  druge, i za administraciju, ona ne postoji (404), a odgovor se ne kešira i ne indeksira. Sadržaj
  reda se ne mijenja; baza sama pazi da fotografiju veže samo njen pošiljalac za svoju poruku u
  istom razgovoru. Brisanje naloga briše fotografije tog naloga (`src/server/account-erasure.ts`
  i okidač uz brisanje teksta poruke); izvoz ih navodi uz poruke. Tehnička granica, ne pravilo
  članarine: 10 fotografija u minuti i 200 na dan po nalogu. „Pročitano” ne traži novu kolonu:
  čita postojeći `message_thread_member.read_sequence` druge strane, i server ga šalje samo dok
  se u razgovoru smije pisati. Server: `src/server/messaging/image.ts`, `service.ts`
  (`attachImage`, `image`) i `src/server/messaging-http.ts`.
- Migracija 0098 (prijavljeni razgovor, odluka vlasnika od 12. 12. 2026.): administracija čita
  razgovor samo iz prijave koju je poslao jedan od dvoje učesnika, dok ta prijava postoji, i kad
  je obrađena (migracija 0099; vlasnik: „neka ostane dok ja ne obrišem”); administracija prijavu
  razgovora briše na kartici prijave, i tada pristup prestaje
  (`/administracija/zahtjevi/razgovor/{prijava}`; fotografije na
  `/api/admin/reported-conversations/{prijava}/images/{slika}`). Adresa nosi prijavu, nikad
  razgovor; bez takve prijave odgovor je 404. Samo čitanje: ne mijenja „Pročitano”, ne piše i ne
  briše. Rečenica gore „za administraciju ona ne postoji” i dalje važi za adresu učesnika.
  `reported_conversation_view` bilježi svako otvaranje (ko, koji razgovor, koja prijava, kada) i
  ne može se mijenjati ni brisati. Server: `src/server/reported-conversation.ts`.
- Backup prije svakog izdanja; čuva se 30 dana.

## 8. Navigacija — jedan model [važi od 11. 12. 2026.]

Vlasnik je 11. 12. 2026. tražio da aplikacija bude „u kompletu promijenjena” u petu verziju
redizajna, 1:1 kao prototip (`redizajn/ekrani/v5/` u `ahi-media`; uzor je Airbnb za iOS, boje su
naše), a šta se mijenja po njegovim željama kaže naknadno. Raniji model s plutajućim dokom i
dugmetom „Objavi” time je zamijenjen.

- **Donja traka na telefonu (korisnik):** Istraži · Sačuvano · Termini · Poruke · Profil. Od
  14. 12. 2026. (iPhone izgled, platno „AhiBizz aplikacija — iPhone izgled”) to je plutajući dok:
  mutna pilula iznad dna ekrana, pet ikona bez vidljivih natpisa (natpis čuje čitač ekrana);
  izabrana stavka je u akcentu. Isto važi za traku vlasnika i administracije. Traka se vidi na
  korijenu svake stavke, a sakriva se na ekranu djelatnosti, u toku korak po korak i u prozorima.
  Plutajući dok i dugme „Objavi” su uklonjeni; Reel se objavljuje iz načina vlasnika djelatnosti.
- **Gost:** ista traka (prototip ne crta posebnu); Sačuvano, Termini, Poruke i Profil vode na
  prijavu ili registraciju.
- **Pretraga:** pilula „Šta tražiš?” na vrhu Istraži otvara prozor preko cijelog ekrana s
  odjeljcima Šta, Gdje i Kada. Kategorije su red ikona ispod pilule.
- **Zvono:** obavijesti su dugme u zaglavlju Poruka i Profila na telefonu i u zaglavlju na
  računaru, s oznakom kad ima novih.
- **Stranica djelatnosti na telefonu:** bez zaglavlja i bez trake; preko fotografije su nazad,
  podijeli i sačuvaj, a na dnu traka s cijenom ili „Zakaži”. Na računaru zaglavlje ostaje.
- **Profil (jedan ekran umjesto menija):** kartica osobe, „Pređi na vlasnika djelatnosti”,
  postavke naloga, članarine i krediti, pomoć, pravni tekstovi, odjava. Jezik i tema su u
  postavkama.
- **Način vlasnika djelatnosti** (kao Airbnbov način domaćina): svoja donja traka Danas ·
  Kalendar · Djelatnosti · Poruke · Meni i „Pređi na korisnika” u Meniju. Dodavanje djelatnosti
  je tok korak po korak s trakom napretka.
- **Računar:** zaglavlje s logom, pilulom pretrage i menijem profila (krug s inicijalima i
  hamburger), bez donje trake.
- **Web početna (`/`, `/ekosistem`, `/zajednica`, `/investment`) ima svoj meni**, urađeno
  29. 11. 2026. po crtežu i prepravljeno u petoj verziji: Šta je AhiBizz · Za vlasnike ·
  Članarine · Pitanja (dijelovi same web početne) · AHI ekosistem · AHI zajednica · AHI
  Investment, te „Prijava” i „Uđi u AhiBizz”. Na telefonu se meni otvara dugmetom. Dok je
  aplikacija zatvorena do otvaranja, umjesto „Uđi u AhiBizz” stoji „Registruj se”. Zaglavlje,
  donja traka i podnožje aplikacije se tu ne prikazuju.
- **Administracija i CMS (odluka vlasnika od 12. 12. 2026., „6 ulaza”):** šest ulaza, Danas ·
  Članovi · Djelatnosti · Sadržaj · Članarine i brojke · Alati, u izgledu pete verzije. Na
  računaru su gornji tabovi i tabele s bočnim detaljem; na telefonu donja traka Danas · Članovi ·
  Djelatnosti · Sadržaj · Meni, a Članarine i brojke i Alati stoje u Meniju. Gdje zaglavlje na
  računaru nema mjesta za šest tabova (prozor uži od 1024 px ili duži jezik), gore stoje ista
  četiri i Meni, a Članarine i brojke i Alati su u Meniju, kao na telefonu; riječ
  „Administracija” uz logo stoji samo gdje stane. Pod ulazima: Danas
  (Pregled, Odluke, Upozorenja), Članovi (jedna lista i kartica člana), Djelatnosti (jedna lista
  i kartica djelatnosti, Opomene, Izdate opomene, Uvoz, Pretprijave), Sadržaj (Naslovna, Baner,
  Članci, Kategorije, Novosti u aplikaciji, Izgled i sadržaj korisnika), Članarine i brojke
  (Članarine, Statistika),
  Alati (Emailovi, Inspektori, Investitori, Odvojena administracija i ostale stavke iz dijela
  2). Starije adrese i dalje rade. Link nazad na javnu stranicu ostaje. „Novosti u aplikaciji”
  (`/administracija/novosti`, od 12. 12. 2026.) su pod Sadržajem: najava koju prijavljena osoba
  vidi jednom, na Početnoj ili korijenu Naloga (PROIZVOD, dio 9b).

Pravilo: jedna stavka postoji na jednom mjestu. Ako je u donjoj traci, nije i u meniju.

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
4. Nova navigacija po dijelu 8 (peta verzija redizajna, 11. 12. 2026.).
5. Zajedničke komponente (dugme, kartica, polje, lista) i prelazak ekrana na njih, po
   prototipu pete verzije.
6. Pregled koda po cjelinama: prijava, djelatnosti, poruke, termini, Reels, administracija.
7. Probno okruženje.
8. Pred puštanje: SEO (sitemap, robots, opisi), pravni tekstovi, provjera emaila s nove domene.
