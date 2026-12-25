# AhiBizz — specifikacija proizvoda

Od 25. 11. 2026., po zahtjevima vlasnika. `docs/DEFINICIJA.md` kaže gdje šta živi u kodu; ovaj
dokument kaže šta korisnik dobija.

Oznake: **[postoji]** već radi, **[novo]** treba izgraditi, **[odlučeno]** vlasnik je potvrdio
25. 11. 2026., **[pitanje]** još čeka odluku vlasnika.

## 1. Kojim redom se aplikacija dizajnira

1. **Ko je korisnik i šta smije:** uloge i paketi (dio 2).
2. **Šta čuvamo:** podaci koje ti ekrani trebaju (djelatnost, jelovnik, pregledi).
3. **Tokovi:** put od prijave do objavljene djelatnosti, korak po korak (dijelovi 3–6).
4. **Ekrani:** tek sad, jer se zna šta svaki mora pokazati.
5. **Izgled:** jedan sistem komponenti za sve ekrane (dio 9).
6. **Mjerenje i naplata:** analitika i plaćanje dolaze na gotove tokove.

Greška koju smo do sada pravili je obrnut red: dotjerivali smo izgled ekrana čiji sadržaj još nije
bio odlučen.

## 2. Paketi

**Članarine [odlučeno 30. 11. 2026.]:** korisniku se paketi predstavljaju kao **članarine**, jer je
djelatnost registrovana kao udruženje (fondacija). U svim tekstovima aplikacije, administracije,
mailova i pomoći piše „članarina” (engleski „membership”, njemački „Mitgliedschaft”, turski
„üyelik”, arapski „العضوية”); imena Basic, Startup, Business i Enterprise ostaju, a imena u kodu,
adrese i vrijednosti u bazi (`package`, `/paketi`) se ne mijenjaju. Članarina je plaćanje
usluge: ne daje pravo na ulaganje, dobit ni finansiranje, ni značku identiteta ni Halal oznaku.

Tri paketa: **Basic**, **Startup**, **Business**. Paket određuje koliko djelatnosti nalog smije
imati i koliko analitike vidi. Paket pripada nalogu, a ne pojedinoj djelatnosti; nalog bez upisa
ima Basic **[postoji]**. Dok naplata na webu nije uključena (`AHIBIZZ_BILLING`), paket ručno mijenja administrator u
`/administracija` → Članovi → kartica člana → „Promijeni članarinu”, uz razlog koji ostaje zapisan **[postoji]**.
Kad je uključena, plaćena članarina paket postavlja sama, a ručna promjena ostaje moguća i
naplata je ne poništava (izgrađeno 5. 12. 2026., nije pušteno; `docs/handover/DODO-PRIPREMA.md`).
Stare oznake `basic`, `business`, `premium` žive samo u arhivi ranijih ugovora i ne koriste se.

| | Basic | Startup | Business |
|---|---|---|---|
| Djelatnosti | 1 | do 3 | do 10 |
| Sobe i apartmani, odnosno automobili, po djelatnosti | 1 | do 3 | koliko želi |
| Cijena mjesečno | besplatno prvih 12 mjeseci, zatim 50 KM | 80 KM | 120 KM |
| Analitika | osnovna | proširena | puna |
| Reels | 1 sedmično | 3 sedmično | 1 svaki dan |
| Oznaka na profilu | „Basic”, neutralna | „Startup” | „Business”, zlatna slova |

Cijene je vlasnik postavio 14. 12. 2026. **[odlučeno]** i one zamjenjuju 29,90 / 49,90 / 99,90 KM
(30. 11. i 9. 12.); godišnja cijena i obavezni period nisu ponovo određeni. Raspodjela članarine
na fond i rad je u `docs/FINANSIJE.md` i ne prikazuje se korisnicima.

**Enterprise [odlučeno 30. 11. 2026.]** je ponuda „po dogovoru”, ne četvrti paket: sve iz
Businessa, djelatnosti bez ograničenja, napredna analitika (konkurencija u gradu, mjesečni
izvještaj i izvoz), poseban okvir profilne slike, isticanje na vrhu kategorije i na naslovnoj,
profesionalno snimanje fotografija i videa za reels (npr. jednom mjesečno) te lični savjetnik i
prioritetna podrška. Na web početnoj stoji kao posebna kartica s dugmetom „Javi nam se”, koje
otvara kontakt formu (`/pomoc#kontakt`) **[postoji]**; nema cijene, naplate ni plaćanja. Nalog ga
ne može imati niti ga administrator može dodijeliti (nije u `packageIds`); kako se dogovoreni uslovi
upisuju i koje od nabrojanog kod provodi je **[pitanje]**. Okvir profilne slike je ukras, nije oznaka
provjere.

Brojevi djelatnosti i cijene su **[odlučeno]**. Granica broja djelatnosti se provodi
**[postoji]**; cijene se još nigdje ne naplaćuju. Prikazane su na jednom mjestu, na web početnoj
(`/`, dio „Članarine”) **[postoji]**, uz rečenicu da naplata još nije uključena i da članarinu do
tada uključuje administracija; svako dugme paketa vodi na registraciju. Brojevi stoje jednom u kodu
(`src/lib/packages.ts`). Administratorski nalog nema paket
ni granicu. Paket se ne može spustiti ispod broja djelatnosti koje nalog već vodi; arhivirane
djelatnosti se ne broje.

Broj soba i apartmana (smještaj) i automobila (najam) koje jedna djelatnost smije imati ide po
paketu vlasnika **[odlučeno 30. 11. 2026.]** i provodi se **[postoji]**: Basic 1, Startup do 3,
Business koliko želi. Za Business, osnivača i administraciju postoji samo tehnička granica od 200
po djelatnosti (migracija 0070). Arhivirane jedinice i automobili se ne broje. Djelatnost koja već
ima više nego što joj paket dopušta (npr. nakon promjene paketa) zadržava sve; samo ne može dodati
novu. Vlasnik vidi „{broj} od {granica}” (na Businessu samo broj), a kad je puno, rečenicu o
pravilu paketa umjesto dugmeta „Dodaj”.

Broj Reelsa po paketu je **[odlučeno]**: Basic jedan sedmično, Startup tri sedmično, Business jedan
svaki dan. Kod to provodi od 26. 11. 2026. **[postoji]**: sedmica počinje u ponedjeljak po
sarajevskom vremenu, osnivač i administracija nemaju ograničenje, a vlasnik u „Moji reels” vidi
dane sedmice i koliko mu je ostalo. Uz to važi najviše 3 aktivna Reela po djelatnosti i 12 po
nalogu, a objavljeni Reel se prikazuje 24 sata **[postoji]**. Reels se prikazuju
na početnoj **[postoji]** i ostaju tamo i u novom izgledu **[odlučeno]**. Broj važi po nalogu, za
sve njegove djelatnosti zajedno **[odlučeno]**. Nije rečeno ostaje li prikaz od 24 sata
**[pitanje]**.

Pravila koja već važe i ostaju:

- Paket ne daje značku provjerenog identiteta ni Halal oznaku. To su odvojene, ručne provjere.
- Plaćanje postoji samo na webu. U Android aplikaciji nema plaćanja; tamo piše da se uplata
  obavlja na `ahibizz.com`.
- Ove cijene zamjenjuju ranije potvrđene 29/49/89 KM mjesečno i 290/490/890 KM godišnje. Nije
  rečeno postoji li godišnja uplata s popustom ni obaveza od 12 mjeseci za Startup i Business
  **[pitanje]**.
- Besplatnih 12 mjeseci Basica teče od objave prve djelatnosti **[pitanje: ili od registracije]**.
  Šta biva s djelatnošću kad rok istekne bez uplate (skriva se ili ostaje vidljiva bez izmjena)
  nije odlučeno **[pitanje]**.

Kad nalog dosegne granicu paketa, dugme „Dodaj djelatnost” objašnjava granicu prije nego što se
obrazac otvori **[postoji]**. Ponuda višeg paketa s tog mjesta dolazi s naplatom **[novo]**.

**Objave za društvene mreže (odluka vlasnika 15. 12. 2026):** AhiBizz ne priprema objave za Facebook i Instagram kao pogodnost članarine dok je Facebook odložen. Ekran „Marketing” se ne nudi u Mom profilu; ranije objave ostaju čitljive na svojoj adresi, a administracija ih i dalje vidi. Uključuje se jednom promjenom (`socialPostsOffered` u `src/lib/social-posts.ts`) i samo njegovom odlukom.

## 3. Moj profil

Prvi ekran nakon prijave (`/nalog`, odjeljak Pregled). Kostur je izgrađen 25. 11. 2026.: zaglavlje,
moje djelatnosti i lista prečica **[postoji]**. Odozgo nadolje:

1. **Zaglavlje:** naslovna slika, profilna slika, ime, oznaka paketa, značka verifikacije ako
   postoji, „član od” s datumom **[postoji]**. Business je ispisan zlatnim slovima na tamnoj
   podlozi. Slike se mijenjaju u odjeljku „Moj profil”; promjena dodirom iz zaglavlja, s mekim
   prelazom, tek dolazi **[novo]**. Vlastitu naslovnu sliku danas ima samo nalog kojem je uključena
   **[pitanje: da li je dobijaju svi paketi]**.
2. **Pregled:** brojke po paketu (dio 7). Na Basicu dvije: pregledi profila i pregledi djelatnosti.
3. **Moje djelatnosti:** do pet djelatnosti sa stanjem (nacrt, na pregledu, objavljeno), brojač
   „1 od 1” i dugme za dodavanje; kad je paket pun, umjesto dugmeta stoji objašnjenje **[postoji]**.
4. **Poruke:** broj nepročitanih **[postoji]**; zadnji razgovori na samom pregledu **[novo]**.
5. **Termini:** sljedeći termin, ako djelatnost prima termine **[postoji]**.
6. **Sponzorisano:** gdje se djelatnost prikazuje i s kakvim rezultatom (dio 6) **[novo]**.
7. **Postavke** i **Pomoć**, a na telefonu i **Odjava** na dnu liste **[postoji]**.

Sve što danas stoji na profilu, a nije na ovom spisku, uklanja se nakon pregleda ekrana.

## 4. Postavke

U postavkama danas stoje **[postoji]**: podaci naloga i lozinka; verifikacija profila (stanje i
link za zahtjev; dodjela ostaje ručna; zahtjevi su od 25. 12. 2026. zatvoreni s natpisom „Uskoro”,
`verificationRequestsOpen` u `src/lib/support-requests.ts`); jezik; tema (uređaj, svijetla, tamna); obavijesti na
uređaju; blokirani korisnici, pravila privatnosti, pristup podacima i brisanje naloga.

Još nema **[novo]**: obavijesti emailom po vrsti; vidljivost profila iz postavki (danas je u
uređivanju profila); povezani Google nalog; aktivne prijave po uređajima s odjavom pojedine.

**Pogodnosti za sestre [novo; nacrt odobren 29. 11. 2026., migracija 0066].** Nalog je isti za
sve. U grupi „Privatnost” stoji prekidač „Pogodnosti za sestre”, isključen dok ga osoba sama ne
uključi. Prekidač samo prikazuje opcije; ništa ne dodjeljuje i ne provjerava, a svako pravilo
server provodi bez obzira na njega. Uz njega idu tri stvari:

- **Pretraga:** filter „Vlasnica je sestra” u pretrazi (oznaka na kartici je javna, vidi dio 5).
- **Termini:** „Samo žensko osoblje” pri traženju termina kod djelatnosti koja ima označene žene.
- **Ko ti može pisati** (`/nalog/ko-moze-pisati`): „Svi”, „Samo osobe koje dopustim” ili „Niko”.
  Vrijedi samo za lične poruke; poruke njenoj djelatnosti stižu odvojeno. Ko nije dopušten može
  poslati zahtjev bez teksta. Zahtjev ne šalje obavijest i ne pravi poruku; vidi se samo kao broj
  uz red u postavkama. „Dopusti” stavlja osobu na listu, „Odbij” briše zahtjev (osoba može pitati
  ponovo kasnije), „Ukloni” briše dozvolu. Prijatelji nisu dopušteni sami od sebe, ali ih može
  dodati jednim dodirom. Kome ona prva napiše, dodaje se među dopuštene, i oni kojima je prva
  pisala prije nego što je izašla iz „Svi”. Pod „Niko” se zahtjev
  ne prima. Lista dopuštenih je cijela istina o tome ko joj smije pisati; blokada i dalje vrijedi
  iznad svega.

## 5. Dodavanje djelatnosti

Jedan tok u koracima umjesto dugog obrasca **[novo; dijelovi postoje]**:

1. **Kategorija i potkategorija.** Izbor određuje koje korake tok ima dalje.
2. **Osnovno:** naziv, opis, telefon, email, web.
3. **Lokacija:** upis adrese pronalazi mjesto i postavlja PIN na kartu; PIN se može povući da se
   ispravi. Alternativa je „Koristi moju lokaciju”. Bez potvrđenog PIN-a nema objave.
4. **Slike:** logo, naslovna, galerija.
5. **Dio koji zavisi od kategorije:**
   - **Rent-a-car:** odmah se otvara „Dodaj vozilo” **[modul postoji]**.
   - **Smještaj:** odmah se otvara „Dodaj sobu ili apartman” **[modul postoji]**.
   - **Usluge s terminima:** usluge, trajanje i radno vrijeme **[modul postoji]**.
   - **Ugostiteljstvo** (restoran, fast food, kafić, pekara, slastičarna, catering): jelovnik i
     porijeklo mesa **[novo]**, opisano ispod.
6. **Pregled i slanje na odobrenje.**

**Jelovnik:** učitavanje PDF-a ili slika, ili unos stavki s cijenom. Rezervacije stolova ostaju
izvan aplikacije.

**Porijeklo mesa:** vlasnik navodi od koga nabavlja meso, posebno za piletinu i za crveno meso.
Ako je dobavljač (mesnica ili mesna industrija) registrovan na AhiBizzu, bira se s liste i
dobavljač potvrđuje saradnju; tek tada piše „Potvrđena saradnja” s vezom na njegov profil. Ako
nije registrovan, upisuje se naziv i prikazuje se kao navod vlasnika. Ovo je podatak o dobavljaču,
a ne Halal certifikat, i tako mora i izgledati **[odlučeno]**.

**Oznaka „Vlasnica je sestra” [novo; nacrt odobren 29. 11. 2026.]:** vlasnica je uključuje sama u
uređivanju djelatnosti i vidi se odmah, na kartici i na stranici djelatnosti. To je njena izjava:
nije oznaka provjere, ne dolazi s paketom ni sa „Sponzorisano”, ne prolazi pregled izmjena i ne
mijenja verifikaciju. Administracija je može ukloniti ako nije tačna. Kad djelatnost promijeni
vlasnika, oznaka se gasi i novi vlasnik je mora ponovo uključiti.

**Osoblje [novo; nacrt odobren 29. 11. 2026.]:** uz usluge s terminima vlasnik upisuje ko radi
usluge (ime, zanimanje, oznaka „Žena”), najviše 20 osoba. Ime i oznaku vide svi posjetioci, pa se
osoba upisuje samo uz njen pristanak; dovoljno je ime. Svi rade sve usluge i dijele jedan kalendar
djelatnosti: dva termina u isto vrijeme nisu moguća. Oznaku „Žena” postavlja vlasnik i aplikacija
je ne provjerava. Kad neko traži „Samo žensko osoblje”, bira jednu označenu ženu; termin čuva
njeno ime i oznaku kakvi su bili u trenutku zahtjeva, a vlasnik pri odobravanju vidi „Traženo
žensko osoblje”.

## 6. Sponzorisano (bivše „isticanje”)

Stari model je uklonjen 25. 11. 2026. Naziv je „Sponzorisano” **[odlučeno]**. Mjesta, trajanja i
plaćanje odlučio je vlasnik 7. 12. 2026. **[odlučeno]**; izgrađeno je (migracija 0085), uživo
tek kad se uključe Ahi krediti. Pravila su u `docs/handover/SPONZORISANO.md`.

- Četiri mjesta, svako na 7, 14 ili 30 dana: „Baner na početnoj” (grad koji vlasnik izabere),
  „Prvi u blizini” (grad djelatnosti, istaknut marker na mapi), „Prvi u kategoriji” (kategorija
  djelatnosti), „Prvi u pretrazi”.
- Plaća se Ahi kreditima (1 KM = 10 kredita); cijene su redovi `promotion_price`. Krediti se
  skidaju kad vlasnik uključi mjesto. Baner čeka odobrenje administracije; odbijen vraća kredite.
- **Domet (zahtjev vlasnika 22. 12.):** „Baner na početnoj” i „Prvi u kategoriji” kupuju se za grad,
  državu ili cijeli svijet, svijet je najskuplji; „Prvi u blizini” ostaje po gradu, „Prvi u pretrazi”
  svugdje. Cijene države i svijeta su prijedlog **[pitanje]**, u `docs/handover/SPONZORISANO.md`.
- Na ekranu `/naplata/sponzorisano` vlasnik vidi stanje kredita i stanje svakog mjesta (aktivno do
  datuma, čeka odobrenje, nije uključeno). Rezultat (prikazi, otvaranja, poruke i pozivi) još nije
  izgrađen: prikazi se ne broje **[novo]**.
- U aplikaciji iz trgovine nema kupovine kredita ni stranice „Oglašavanje na AhiBizzu”.
- **Play aplikacija, odluka vlasnika od 19. 12. 2026** (crteži 47 i 48 na platnu „AhiBizz Play: tok od
  prvog pokretanja”; server za to izgrađen 20. 12.: `/api/credits` i `/api/credits/sponsored` rade i u
  Play izdanju, bez kupovine, migracija 0124):
  - Krediti se u aplikaciji **troše**, ne kupuju. Vlasnik vidi stanje Ahi kredita, bira jedno od
    četiri mjesta i trajanje, i uključuje ga kreditima. Dopuna ide samo preko weba.
  - Nigdje nema dugmeta ni linka za dopunu ili plaćanje. Stoji samo tekst „Krediti se dopunjavaju
    na webu. Posjeti ahibizz.com”, a kod članarine „Članarina se mijenja i plaća na webu. Posjeti
    ahibizz.com”.
  - Aplikacija ne prikazuje cijene u novcu, ni za članarine ni za kredite. Cijene mjesta pišu samo
    u kreditima.
  - Baner na početnoj se mijenja kao trivision pano: uspravne lamele se okrenu u talasu, a dok
    slika stoji vidi se cijela, bez linija. Jedan baner je stalni i naš: „Istakni se među
    ostalima.” Otvara ekran „Istakni se”, koji objašnjava kako se reklamirati i vodi na izbor mjesta.
  - **[odlučeno 19. 12.]** U jednom gradu smije biti do **pet** plaćenih banera istovremeno. Oni
    se smjenjuju na baneru zajedno s našim stalnim. Kapacitet je pet po gradu od migracije 0124
    (ranije jedan); web ih smjenjuje svake minute, aplikacija dobija sve. Pano ima tri lica, pa se slika na skrivenom
    licu zamijeni prije sljedećeg okreta.
  - **[pitanje]** „Baner ispod kategorije” kao peto mjesto: vlasnik ga je spomenuo, nema cijenu ni pravila.
- Sponzorisani prikaz ne daje nikakvu značku i uvijek je označen „Sponzorisano”.

## 7. Analitika

Vlasnik je 23. 12. 2026. odobrio novi izgled **[postoji]**: profil člana s djelatnošću ima četiri
taba (Djelatnosti, Analitika, Isticanje, Reels), isto za sve članarine; Diamond glava je samo za
osnivača. Analitika se otvara tek dodirom na svoj tab, ista je i na `/nalog/analitika`. Isticanje
pokazuje cijene u kreditima i vodi na Sponzorisano s već izabranim mjestom; ništa ne troši samo.

Šta se bilježi: prikaz profila, prikaz djelatnosti, pojavljivanje u rezultatima, dodir na telefon,
poruku, kartu i web. Bilježi se zbirno po danu, bez praćenja pojedinog posjetioca, i čuva 13
mjeseci.

| | Basic | Startup | Business |
|---|---|---|---|
| Pregledi profila i djelatnosti, 30 dana | da | da | da |
| Po danima, graf | — | da | da |
| Rekord i slabi dani | — | da | da |
| Odakle dolaze (pretraga, kategorija, karta, Reels, plaćeno mjesto) | — | da | da |
| Dodiri na telefon, poruku, kartu i web (zbir) | da | da | da |
| Šta najviše gledaju (slike, jelovnik, termini, recenzije…) | — | — | da |
| Poređenje s prethodnim periodom | — | — | da |
| Po gradovima i po satima | — | — | da |
| Rezultati sponzorisanog prikaza po mjestu | zbir | zbir | detaljno |
| Izvoz | — | — | da |

## 8. Kategorije

Lista treba pokriti sve poslovne djelatnosti od prvog dana **[novo; danas ih je nekoliko]**:
Ugostiteljstvo; Smještaj; Rent-a-car i prevoz putnika; Transport i logistika; Auto-moto servisi;
Ljepota i njega; Zdravstvo; Trgovina; Hrana i poljoprivreda (mesnice, mesna industrija, farme,
pekare); Proizvodnja; Građevina i majstori; Dom i vrt; Čišćenje i održavanje; IT i digitalne
usluge; Poslovne usluge (računovodstvo, pravo, marketing, prevodi); Finansije i osiguranje;
Nekretnine; Obrazovanje i kursevi; Sport i rekreacija; Događaji i vjenčanja; Turizam i putovanja;
Mediji, foto i dizajn; Djeca i porodica; Kućni ljubimci; Udruženja i fondacije. Svaka dobija
potkategorije; tačan spisak ide vlasniku na potvrdu prije unosa.

## 9. Izgled

- **Minimalizam:** jedna mirna površina, tanke linije, mnogo prostora, malo boja.
- **Paleta [odlučeno 14. 12. 2026., boje B; zamjenjuje paletu od 25. 11.]:** isti logo. Grafitna
  osnova u dvije teme (tamna i svijetla) i jedan smaragdni akcenat za glavnu radnju: `#3CCB8F` na
  tamnoj, `#0A6E4B` na svijetloj. Vrijednosti su u `src/app/globals.css` (`--ui-*`); boja se u
  stilove ne upisuje direktno.
- **Tamna tema je zadana [odlučeno 30. 11. 2026.]:** ko nije izabrao temu vidi tamnu, ne temu
  uređaja. Izbor „Uređaj” u postavkama ostaje. Okrugli prekidač mjesec/sunce („Promijeni temu”) u
  zaglavlju web početne i aplikacije bira drugu temu, pamti je na uređaju kao postavka i, za
  prijavljen nalog, sprema je i na nalog. Nalozi kojima je tema već zapisana kao „Uređaj” (i oni
  kojima je zapisana samo po starom zadanom stanju baze) zadržavaju je.
- **Zlato** samo za riječ Business, uvijek na tamnoj podlozi. Glavna radnja je u boji akcenta.
  Jedini izuzetak je zlatnik u animaciji otvaranja i pri povlačenju za osvježavanje, koji je
  vlasnik tražio.
- **Logo [odobreno 25. 11. 2026., uz animaciju otvaranja]:** oblik znaka i slova je nepromijenjen.
  „ahi” i tačka su u boji akcenta, znak i „bizz” u boji teksta teme; na podlozi u boji akcenta i
  preko fotografije logo je jednobojan. Crta ga komponenta `AhiLogo`.
- **Otvaranje [odobreno 25. 11. 2026.]:** pri prvoj posjeti početnoj na jednom uređaju odigra se
  jednom: zlatnik padne ispod znaka, uskoči u krug u njegovom ćošku i postane ta rupa, zatim
  isklizne natpis i ispod njega „Naša mreža, naša snaga.” Traje oko četiri i po sekunde, dodir ili
  tipka je prekida, a uz smanjeno kretanje se ne prikazuje.
- **Povlačenje za osvježavanje [odobreno 25. 11. 2026.]:** na Početnoj, Pretrazi, Porukama i
  Obavijestima, samo kad je ekran na samom vrhu. Sadržaj ide za prstom, sve teže što se dalje
  vuče, a zlatnik se kotrlja po njegovom rubu prema znaku. Na 80 px zlatnik uskoči u rupu i znak
  dobije punu boju; ko tada pusti, osvježava. Zlato postane rupa, svjetlo ide rubom znaka dok
  sadržaj ne stigne (najmanje 0,6 s), zatim znak ode gore. Ko pusti ranije, sve se vrati za 200 ms
  i ništa se ne učitava. Na Početnoj logo putuje sa fotografijom, na ostalim ekranima zaglavlje
  stoji. Uz smanjeno kretanje nema zlatnika: znak se pojavi i blago pulsira dok traje učitavanje.
  Pravila su u `src/lib/pull-to-refresh.ts`.
- **Pismo:** Figtree za cijeli interfejs (od 14. 12. 2026., umjesto Manropea), s vlastitog servera; arapski tekst koristi sistemsko pismo.
- **Oblik:** jedna ljestvica zaobljenja (`--ui-radius-xs` do `--ui-radius-xl`): kontrole 16 px,
  kartice 24 px, oznake potpuno zaobljene.
- **Donja traka:** lebdi iznad sadržaja, samo ikone, tačka ispod trenutne i krug u boji akcenta za
  objavu.
- **Kartica djelatnosti [urađeno 25. 11. 2026.]:** fotografija s gradacijom, srce i stanje
  („Otvoreno do 22:00” ili „Zatvoreno”) preko nje, ocjena na pločici u boji akcenta, logo na rubu
  fotografije, naziv s oznakom verifikacije, mjesto, dva reda opisa, sadržaji kao kružići i tri
  radnje u dnu. Nivo cijena je na crtežu, ali podatak još ne postoji **[novo]**.
- **Početna, pretraga i stranica djelatnosti [urađeno 25. 11. 2026.]:** po crtežima; raspored na
  širokom ekranu nije crtan i izveden je iz telefonskog.
- **Web početna [urađeno 29. 11. 2026.]:** po crtežima „Web početna” (računar i telefon). Vidi je
  posjetilac bez prijave na `/`; prijavljeni, instalirana aplikacija i Play izdanje tu vide
  početnu aplikacije, koja je za sve i na `/pocetna`. Ima svoje zaglavlje i podnožje i redom:
  naslov sa slikom aplikacije (izmišljene djelatnosti), „Šta je AhiBizz” u šest kartica, „Za
  vlasnike” u tri koraka, „Za sestre”, „Ahi bot”, „Članarine” s cijenama, „AhiBizz set”,
  „Pitanja” i završni poziv (redoslijed od 30. 11. 2026.). U naslovu je telefon s petljom
  registracije (izmišljena osoba, 16 s) i kartica „Instaliraj AhiBizz već sada” s oznakama
  „Google Play · uskoro” i „App Store · uskoro”; „Instaliraj” odmah nudi instalaciju kad je
  preglednik dozvoli, inače vodi na `/instaliraj`, koja je otvorena i dok je aplikacija zatvorena. Tri
  kartice „Za sestre” nose oznaku „Uskoro”, jer te mogućnosti još ne postoje **[novo]**. Umjesto
  nacrtanih rečenica o plaćanju stoji: „Naplata još nije uključena. Članarinu ti do tada uključuje
  administracija.” Stranice plaćanja nema. Kretanje je ukras: naslov ulazi pri učitavanju, znak
  logotipa u pozadini polako klizi, slika aplikacije lebdi; uz „manje kretanja” naslov se samo
  pojavi (blijeđenje), a ništa drugo se ne miče.
- **AHI ekosistem i AHI zajednica [urađeno 29. 11. 2026.]:** po crtežu „Web AHI”, na `/ekosistem`
  i `/zajednica`, sa zaglavljem i podnožjem web početne. Ekosistem ima pet kartica: AhiBizz nosi
  „Radi”, Ahi zajednica, Ahi Credits i Ahi bot „Uskoro”, a AHI Investment oznaku „Prijave
  investitora”, rečenicu „Investitori i poduzetnici iz AhiBizza, kroz sedam modela finansiranja.”
  i link na `/investment`. Zajednica najavljuje projekte, članove i objave; ništa od toga još
  ne postoji **[novo]**. Od 29. 11. 2026. zajednica ima i dio „Isti modeli, kroz zajednicu.” sa
  sedam modela i rečenicom: „AHI zajednica planira podržavati poduzetnike kroz iste modele kao
  AHI Investment. Način finansiranja objavljujemo kad bude pravno uređen.” Izvor novca se ne
  imenuje; članarine i paketi se ne spominju. U Play izdanju obje adrese su zatvorene.
- **AHI Investment, prva faza [urađeno 29. 11. 2026., po crtežu; lista u administraciji nije
  crtana]:** javna stranica `/investment` uz web početnu, otvorena i dok je aplikacija
  zatvorena, zatvorena u Play izdanju.
  - Sadržaj: uvod, tri koraka (prijaviš se; pregledamo prijavu; dobijaš biznis planove, a taj
    treći korak „otvaramo naknadno”), sedam modela i prijava. Modeli: Mudaraba (Finansiranje
    poduzetnika bez kapitala), Mušaraka (Zajedničko pokretanje biznisa), Mušaraka mutenakisa
    (Privremeno investicijsko partnerstvo), Murabaha (Finansiranje nabavke opreme i robe),
    Idžara (Iznajmljivanje opreme i vozila), Kard hasen (Beskamatna pomoć poduzetnicima) i
    Istisna (Finansiranje proizvodnje i izgradnje).
  - Prijava investitora: ime i prezime, email, telefon, grad, okvirni iznos (do 10.000 KM;
    10.000 – 50.000 KM; više od 50.000 KM; još ne znam), modeli koji ga zanimaju (barem jedan) i
    saglasnost da ga administracija kontaktira, s linkom na pravila privatnosti. Šalje je svako,
    s nalogom ili bez. Nakon slanja piše „Prijava je poslana.” i da se javljamo emailom. Uz
    obrazac stoji: „Prijava nije ugovor ni obaveza ulaganja. Kroz AhiBizz se ne uplaćuje novac.”
    Odstupanja od crteža, čekaju vlasnika: iznad naslova obrasca piše „Prijava investitora”
    umjesto „Prijava” (sama riječ „Prijava” je u katalogu tekst za prijavu na nalog i prevodi
    se kao „Sign in”); potvrda nakon slanja stoji na mjestu obrasca, a na crtežu je u lijevoj
    koloni.
  - Čega nema: uplate, ugovora, biznis planova, slanja dokumenata i emaila iz aplikacije (odgovor
    piše administracija iz svog programa za poštu). Nigdje se ne govori o dobiti, prinosu ni
    garancijama, i paket ili članstvo ne daju pravo na ulaganje, dobit ni finansiranje.
  - Zaštita: server provjerava svako polje i dužinu (znakove broji kao tabela, a email adresa
    je samo ASCII); obrazac prima samo zahtjev s vlastite adrese sajta; najviše 5 slanja na sat
    s jedne email adrese (brojači u `auth_attempt_limit`, ključ je otisak adrese, ne adresa);
    ponovljeno slanje s iste adrese unutar 10 minuta ne pravi drugi red i odgovara kao uspjeh;
    lični podaci se ne pišu u logove. Zajednička granica za sve je dnevna: najviše 200
    **sačuvanih** prijava u 24 sata (ponovljeno i odbijeno slanje se ne broji), pa poplava s
    izmišljenih adresa ostavi najviše toliko redova dnevno; dok traje, obrazac piše „Danas smo
    primili previše prijava. Pokušaj sutra.” Kad ingress čuvar bude smio javljati IP klijenta
    (`AHIBIZZ_INGRESS_TRUST_CLIENT_IP`, sada isključeno), važi i 10 slanja na sat po klijentu.
    **[pitanje]** Dnevnu granicu (200) i šta je važnije, manje smeća ili da obrazac nikad ne
    stane, odlučuje vlasnik; bez pouzdanog IP-a jedno isključuje drugo.
  - Administracija (`/administracija/investitori`): broj novih prijava, pretraga po tačnoj
    email adresi iz prijave (u svim stanjima; adresa se šalje u tijelu zahtjeva, ne u adresi
    stranice), lista po stanju (nova, kontaktirana, prihvaćena, odbijena) u kojoj red pokazuje
    ime, email, grad i iznos, jedna prijava sa svim podacima, izmjena stanja i
    bilješka koju vidi samo administracija, te trajno brisanje uz potvrdu na samoj stranici.
    Do liste vodi dio „Investitori” u meniju Članovi, s brojem novih; nove prijave stoje i na
    „Danas” među onim što čeka.
  - U aplikaciji: red „Ahi investment” u Meniju vodi na ekran `/ahi-investment` (oznaka da su
    prijave otvorene, kratak opis, dugme „Prijavi se kao investitor” koje vodi na
    `/investment#prijava`, sedam modela i napomena da slanje biznis planova otvaramo naknadno).
    Ekran je stranica aplikacije, pa je zatvoren dok je aplikacija zatvorena.
  - **[pitanje]** Tekst na `/privatnost` još ne spominje prijavu investitora; prijedlog dopune
    je u `docs/handover/PRIVATNOST.md` i čeka vlasnika. Koliko dugo se čuva prijava koja nije
    prihvaćena nije odlučeno; sada ostaje dok je administracija ne obriše.
- **Pretprijave [izgrađeno 29. 11. 2026., ekran nije crtan; ništa nije pokrenuto]:** vlasnik je
  tražio da 35 osoba iz ranije pretprijave dobije nalog po imenu i prezimenu, svoju djelatnost i
  email da su u pretprijavama i da će biti obaviještene kad aplikacija krene. Radi se na
  `/administracija/pretprijave`, a pokreće ga sam vlasnik s pripremljenom datotekom.
  - Datoteka: jedan JSON, do 12 MB, 1 do 50 zapisa (`ahibizz-preregistration-import`, verzija 1;
    oblik je opisan u `src/lib/preregistration-import.ts`). Zapis nosi ID ranije prijave, ime i
    email vlasnika, javne podatke djelatnosti, kategoriju i podkategoriju po nazivu, logo ili
    ništa, i „notify”. Osoba s dvije djelatnosti stoji u dva zapisa s istim vlasnikom.
  - Provjera („šta bi uvoz napravio”): čim se datoteka izabere, server je provjeri cijelu,
    svako polje pravilima aplikacije, i ništa ne upisuje. Pogrešna datoteka se odbija cijela, s
    listom „Zapis N: …” i imenom polja. Ispravna pokazuje brojeve (novi nalozi, novi nacrti,
    nove kategorije, već uvezeno, ko dobija obavijest, kome je zadržana) i red za svaki zapis.
    Kategorija ili podkategorija koje nema dodaje se, isto kao kod starijeg uvoza djelatnosti,
    i odmah je vidljiva u javnoj listi kategorija, prazna dok se u njoj nešto ne objavi; zato
    vlasnik potvrđuje nazive novih kategorija prije uvoza (provjera ih navodi po zapisu).
  - Uvoz: uz potvrdu na stranici. Svaki zapis u vlastitoj transakciji. Nalog: ime iz datoteke,
    obična uloga, bez lozinke, email nepotvrđen, čeka odobrenje; ako nalog s tom adresom već
    postoji i adresa mu je potvrđena, ne mijenja se, samo dobija djelatnost. Nalog s tom adresom
    koji adresu nije potvrdio može biti tuđi (registracija je otvorena svakome), pa takav zapis
    zaustavlja cijelu datoteku („Nalog s ovom adresom već postoji, a adresa nije potvrđena”) dok
    osoba ne potvrdi adresu ili se zapis ne izostavi. Djelatnost: nacrt, nije objavljena i niko je
    ne vidi osim vlasnika i administracije; logo prolazi istu obradu kao postavljena slika. Ne
    upisuje se paket, datum, verifikacija, Halal oznaka ni „Vlasnica je sestra”. Ista datoteka drugi
    put ne pravi ništa („Već uvezeno”). Ako jedan zapis ne uspije, uvoz stane; raniji ostaju, a
    ista datoteka se pokrene ponovo.
  - Obavijest: zaseban korak „Pošalji obavijest pretprijavljenima”. Pokazuje koliko osoba čeka,
    traži potvrdu na stranici i šalje jedan po jedan, redovnim putem slanja. Dobija je samo
    osoba čiji zapis ima „notify”: true i koja je još nije dobila; poslano se bilježi po nalogu,
    pa drugi pritisak ne šalje ništa dvaput. Javlja koliko je poslano i kome nije; neuspjelo se
    može ponoviti poslije dvije minute. Slanje je „najmanje jednom”: ako je poštanski server
    poruku primio, a odgovor se izgubio, ona se vodi kao neuspjela i ponovljeno slanje može istoj
    osobi donijeti drugu kopiju (obje nose isti Message-ID). „notify”: false zadržava email dok kasnija datoteka ne
    kaže drugačije. Dok je aplikacija otvorena ovaj email se ne šalje, jer kaže da nije.
  - Email: predmet „Tvoja pretprijava je zabilježena — AhiBizz”. Naslov kaže da je
    pretprijava zabilježena, a tekst da su pripremljeni nalog i djelatnost (po nazivu), da aplikacija još nije
    otvorena i da se javljamo emailom kad se otvori, da ne treba ništa raditi, i kako tražiti
    brisanje. Nema dugmeta ni linka u aplikaciju, datuma, paketa, cijena, verifikacije ni
    ulaganja. Vidi se među primjerima na `/administracija/emailovi`.
  - Ulazak: osoba kasnije na „Zaboravljena lozinka” upiše svoju adresu, linkom iz emaila postavi
    lozinku i time potvrdi adresu. Nalog zatim, kao i svaki, čeka da ga administracija odobri.
    Ko se umjesto toga ponovo registruje istom adresom, dobija taj isti email za postavljanje
    lozinke (samo nalog koji je napravio uvoz i još nema lozinku); prijava Google nalogom mu
    radi tek nakon toga.
    Otvaranje aplikacije i obavijest o otvaranju ostaju zasebni koraci; ovo ih ne pokreće.
    Obavijest o otvaranju je email „AhiBizz je otvoren” (ispod, uz zatvorenu aplikaciju): uvezen
    nalog bez lozinke u njemu dobija svoj link za postavljanje lozinke.
  - Besplatna prva godina: kod danas ne broji ništa, i uvoz ne pokreće nikakav rok.
    **[pitanje]** Od kog dana pretprijavljenima teče besplatna godina (otvaranje, odobrenje
    naloga, objava djelatnosti) odlučuje vlasnik prije nego što se brojanje ugradi.
  - Paket: uvezeni nacrti se ne broje u ograničenje paketa pri uvozu. **[pitanje]** Osoba s
    više pretprijavljenih djelatnosti nego što Basic dozvoljava: provjera je označi („Više
    djelatnosti nego što paket dozvoljava”); da li dobija veći paket ili objavljuje jednu
    odlučuje vlasnik. Aplikacija danas ne broji ograničenje pri slanju na pregled.
  - Brisanje na zahtjev: na istom ekranu, po email adresi, za osobu čiji nalog još nikad nije odobren, bilo da ga je napravio uvoz ili je postojao
    (`docs/handover/PRIVATNOST.md`).
- **Prijava, registracija i lozinka [urađeno 25. 11. 2026.]:** po crtežima. Prijava i registracija
  počinju fotografijom s logom, dva ekrana lozinke znakom i putem nazad; na telefonu nemaju
  zaglavlje ni dno stranice. Nova lozinka se upisuje dvaput. „Nalog čeka odobrenje” pokazuje tri
  koraka (registracija, potvrda emaila, odobrenje administratora) i javlja se nakon registracije,
  nakon potvrde emaila i kad se neodobren nalog pokuša prijaviti. Dugme za Google ostaje s
  Googleovim znakom u četiri boje. Na širokom ekranu obrazac je u kartici pored fotografije.
- **Moj profil, Meni, Postavke i Jezik [urađeno 25. 11. 2026.]:** po crtežima. Na telefonu je
  „Moj profil” prvi ekran naloga: avatar s prstenom u boji akcenta, paket, „Moje djelatnosti” s
  inicijalima i stanjem, pa redovi Poruke, Termini, Prijatelji, Sačuvano i Moji reels. Dugme u
  njegovom zaglavlju i dugme menija u zaglavlju stranice vode na ekran **Meni** (`/meni`), koji
  na telefonu zamjenjuje padajući meni: kartica naloga ili prijava, pa grupe Nalog, AhiBizz,
  Pomoć i pravila i Brisanje, i Odjava na dnu. **Jezik** (`/jezik`) je lista s jednim izborom.
  **Postavke** su grupe redova; tema se bira u tri dijela i sprema odmah. Na širokom ekranu
  ostaju bočna traka naloga i padajući meni. Bedževi i Ahi zajednica u Meniju pišu „Uskoro” i ne
  vode nikuda; Ahi investment od 29. 11. 2026. vodi na svoj ekran (u Play izdanju i dalje piše
  „Uskoro”). S crteža još nema: pregledi profila i djelatnosti (dolaze s
  analitikom), red Sponzorisano, Google nalog, obavijesti emailom, vidljivost profila, aktivne
  prijave i red Paket u Postavkama, jer za njih podatak ili funkcija još ne postoji **[novo]**.
- **Objava djelatnosti u koracima [urađeno 25. 11. 2026.]:** po crtežima, u pet koraka: čime se
  baviš (kategorije kao pločice, podkategorije kao oznake), osnovni podaci, mjesto na mapi s
  adresom, slike, pa kartica onako kako će je ljudi vidjeti. Prva tri koraka spremaju nacrt, slike
  se dodaju na taj nacrt, a zadnji korak ga šalje na pregled (administrator objavljuje odmah). Na
  telefonu je tok ekran za sebe, s izlazom gore i radnjama uz donji rub. Postojeća djelatnost se i
  dalje uređuje u jednom obrascu. S crteža još nema: korak „Jelovnik i meso” i potvrda „PIN je na
  pravom mjestu”, jer podatak, odnosno pravilo, još ne postoji **[novo]**.
- **Mapa svijeta [urađeno 25. 11. 2026.]:** po crtežima Globus, Država i Mapa. `/mapa` se otvara
  globusom od tačaka koji se polako okreće (krug za 80 s) i ima svjetlo na svakom mjestu gdje
  postoji djelatnost; prst ga okreće. Ispod su države s brojem djelatnosti. Dodir na državu (red
  ili svjetlo) okrene globus prema njoj i otvori Google mapu te države: krug s brojem za svaki
  grad, a ispod naziv države, gradovi i lista djelatnosti. Grad otvara ulice: pin s ikonom
  kategorije za svaku djelatnost, grupa s brojem gdje su djelatnosti blizu jedna drugoj, pretraga
  i kategorije, kartica odabrane djelatnosti („Uputstva”, „Otvori profil”) i „Moja lokacija”.
  Gdje se čovjek nalazi stoji u adresi (`?drzava=BA&grad=Sarajevo`, `?djelatnost=…`), pa Nazad i
  podijeljeni link rade očekivano. **Sve karte su Google mape** u bojama aplikacije, svijetle i
  tamne (`src/lib/google-maps.ts`); OpenStreetMap se više ne koristi, a kad Google nije dostupan
  piše „Mapa trenutno nije dostupna.”. Isti globus je na baneru Početne. Dodir na grupu približi
  kartu dok se njene djelatnosti ne razdvoje, a odabrani pin se pomjeri ispod traka i iznad
  kartice. S crteža još nema: dugme Filteri na mapi i marker „Sponzorisano” **[novo]**.
- **Uputstva do djelatnosti [urađeno 26. 11. 2026.]:** po crtežima Uputstva i „Animacija:
  putanja”. „Uputstva” na stranici djelatnosti i na kartici na mapi otvaraju
  `/djelatnosti/{id}/uputstva`: Google mapa u bojama aplikacije i putanja od mjesta gdje čovjek
  stoji do djelatnosti, koja se iscrta za pola sekunde; zatim list s vremenom, dužinom, satom
  dolaska i prvim koracima, pješice ili automobilom. „Kreni” približi kartu čovjeku: tačka klizi
  po putanji ravnomjerno između dva očitanja lokacije, gore stoji sljedeće skretanje i koliko je
  do njega, a ekran se ne gasi. Kartu je moguće pomjeriti rukom, pa „Moja lokacija” vraća na
  čovjeka. Ko skrene s putanje više od 60 m dobije novu, bez prekida prikaza; na 25 m od cilja
  piše „Na odredištu si” s „Otvori profil” i „Završi”. Putanju računa Googleov Routes API preko
  ključa mape (naplaćuje se po upitu, Google daje besplatnu mjesečnu količinu), a tekst koraka
  je Googleov. Bez dozvole za lokaciju, ili kad Google ne vrati putanju, ostaju poruka, zračna
  udaljenost i „Otvori u Google Maps”. Pregled djelatnosti koja još nije javna i dalje vodi u
  Google Maps. Šta se pritom šalje Googleu piše u Privatnosti **[novo]**.
- **Radno vrijeme [urađeno 26. 11. 2026.]:** po crtežima Radno vrijeme i „Radno vrijeme,
  prikaz”. Na stranici djelatnosti stanje („Otvoreno do 22:00”) otvara list odozdo: je li
  otvoreno i kad se to mijenja („zatvara se u…”, „otvara se u…”), pa sedam dana s označenim
  današnjim. Odjeljak s radnim vremenom u samoj stranici više ne postoji. Vlasnik uređuje sedmicu
  u redovima: dan, od–do i prekidač; „Kopiraj ponedjeljak na radne dane”; „Pauza u toku dana”
  dijeli sve otvorene dane u koje stane, a pojedini dan se potom može posebno dotjerati;
  vremenska zona i sadržaji (Wi-Fi, parking i ostalo) su na istom ekranu. Rad poslije ponoći
  upisuje se kao jedno vrijeme (18:00–02:00) i tako se i prikazuje; u bazi ostaje podijeljen po
  danima kao i dosad, pa migracije nema. S crteža još nema: neradni dani (praznici), jer taj
  podatak ne postoji, a tiče se i termina **[novo]**.
- **Zakazivanje termina [urađeno 26. 11. 2026.]:** po crtežu Termin. Na stranici djelatnosti
  usluga se bira u kartici s redovima (naziv, trajanje, cijena), dan u traci od sedam dana koja
  se strelicama pomjera po sedmicu do 90 dana unaprijed, a vrijeme u mreži slobodnih termina.
  Ispod je sažetak (usluga, dan i vrijeme, ukupno) i „Pošalji zahtjev”, uz napomene da se plaća
  kod djelatnosti i da zahtjev odmah zauzima termin dok ga vlasnik ne potvrdi ili odbije. Poslan
  zahtjev pokaže šta je traženo i vodi u „Moji termini”. Ponašanje (provjera slobodnih termina,
  ponovni pokušaj, prijava) je isto kao prije. S crteža nema: poseban ekran sa zaglavljem
  djelatnosti (zakazivanje ostaje dio stranice djelatnosti), precrtani zauzeti termini i dani
  označeni kao zatvoreni, jer javni odgovor nosi samo slobodne termine **[novo]**.
- **Moji termini [urađeno 26. 11. 2026.]:** po crtežu Moji termini. Termin je kartica: pločica s
  danom (dan u sedmici i broj), šta je i gdje, stanje u oznaci (potvrđen, čeka, otkazan ili
  odbijen, održan) i ispod radnje „Uputstva” (za potvrđene koji tek dolaze), „Poruka” i „Otkaži”.
  Iste kartice služe za usluge, najam vozila i smještaj: za najam stoji od kada do kada, za
  smještaj broj noćenja i do kada. Termin van tekućeg mjeseca u redu nosi i datum, jer pločica
  kaže samo dan. Otkazivanje traži dva pritiska („Otkaži”, pa „Sigurno?”), jer tri dugmeta stoje
  jedno do drugog. „Aktuelni” i „Historija” su dvije oznake; u historiji kartica gubi boju
  pločice. „Uputstva” djelatnosti bez upisane lokacije vode na njenu stranicu. S crteža nema:
  prekidač „Moji termini / Kod mene” (dolazi s vlasnikovom stranom), jedna lista za sve vrste
  (ostaju tri grupe, svaka sa svojim stranicama) i Ahi Credits u historiji **[novo]**.
- **Najam vozila [urađeno 26. 11. 2026.]:** po crtežu Najam. Posjetilac na stranici djelatnosti
  bira vozilo među karticama (izabrano je otvoreno: slika ili znak, cijena, gorivo, mjenjač,
  godište, sjedišta i opis), zatim preuzimanje i vraćanje u dvije pločice: gornji dio pločice
  otvara kalendar uređaja, donji listu sati. Sat se bira u koracima od pola sata; prije se mogao
  upisati bilo koji minut. Prva ponuda je sutra u 09:00 na 24 sata. Ispod stoje zauzeti dani u
  narednih šest mjeseci, sažetak (broj započetih sati ili započetih 24 sata, cijena, ukupno) i
  „Pošalji zahtjev”. Zauzet period se kaže odmah i dugme se gasi. Poslan zahtjev pokaže šta je
  traženo i vodi u „Moji termini”. Pravila (obračun, provjera dostupnosti, zahtjev s nepoznatim
  ishodom, prijava) su ista kao prije. Vlasnik i dalje koristi stari kalendar vozila. S crteža
  nema: poseban ekran sa zaglavljem djelatnosti i ikone u oznakama vozila **[novo]**.
- **Rezerviši boravak [urađeno 26. 11. 2026.]:** po crtežu. Posjetilac bira jedinicu među
  karticama (slika, vrsta, kreveti, cijena po noći; izabrana pokaže opis i ostale slike), pa
  dolazak i odlazak u mjesecu: prvi dodir je dolazak, drugi odlazak. Zauzete noći su precrtane;
  dan kad zauzeta noć počinje može biti dan odlaska. Ispod su dvije pločice (koju stranu sljedeći
  dodir mijenja), sažetak (noćenja, cijena, ukupno) i „Pošalji zahtjev". Pravila su ista kao
  prije, uključujući provjeru zahtjeva s nepoznatim ishodom **[novo]**.
- **Zahtjevi i termini, vlasnik [urađeno 26. 11. 2026.]:** po crtežu, za smještaj i najam. Zahtjev
  je kartica s inicijalima gosta (lokot za ručnu blokadu), šta i kada, iznosom i radnjama
  „Odobri", „Odbij" ili „Otkaži" (dva pritiska). Dvije grupe: „Čeka odgovor" i „Potvrđeno
  uskoro". S crteža nema: „Poruka" gostu (rezervacija ne nosi osobu kojoj bi se pisalo) i
  kartice „Potvrđeno" i „Historija" (vlasnik vidi samo ono što dolazi) **[novo]**.
- **Sobe i apartmani, vlasnik [urađeno 26. 11. 2026.]:** po crtežu. Jedinica je red sa slikom,
  vrstom, krevetima i cijenom, prekidačem za online booking i „Uredi"; ispod je zauzetost jedne
  jedinice (bira se imenom) s kalendarom za zatvaranje noći. S crteža nema: jedan prekidač za
  cijelu djelatnost (postavka ne postoji; svaka jedinica ima svoj) i „Ručni unos" gosta **[novo]**.
- **Moja djelatnost [urađeno 26. 11. 2026.]:** po crtežu, za svaku djelatnost u listi vlasnika:
  logo, naziv, grad, stanje i „Javni profil", pa grupe redova Podaci (osnovni podaci, slike, radno
  vrijeme), Booking (smještaj, automobili ili termini), Vidljivost (Reels) i Stanje (objava,
  izmjene, vraćanje u nacrt, arhiviranje, brisanje). Redovi otvaraju iste ekrane kao prije. S
  crteža nema: brojke pregleda, poruka i ocjene, Analitika i Sponzorisano (ne postoje), stanje
  lokacije i broj slika u redu i prekidač „Sakrij djelatnost" (sakrivanje je arhiviranje) **[novo]**.
- **Razgovor, vlasnik [urađeno 26. 11. 2026.]:** linija „N nove poruke" označava gdje počinju
  poruke koje su bile nove kad je razgovor otvoren (u svim razgovorima). Djelatnost u svom
  sandučiću ima „Brze odgovore" (zahvala, radno vrijeme, lokacija): rečenica s linkom na profil ili
  uputstva ide u nacrt, vlasnik je može promijeniti prije slanja. S crteža nema: „za <djelatnost>"
  ispod imena, poziv, „Jelovnik" i uređivanje brzih odgovora **[novo]**.
- **Blog i članak [urađeno 26. 11. 2026.]:** po crtežima. Lista: naslov s dugmetom pretrage,
  teme kao oznake (i „Sačuvani članci"), izdvojeni članak kao velika kartica, ostali kao redovi.
  Članak: obojena traka teme s „Nazad" i „Podijeli", tema, naslov, datum i trajanje čitanja,
  uvod, tekst, čuvanje i „Pročitaj još" iz iste teme. Članci nemaju slike, pa svaka tema ima svoju
  boju i znak umjesto fotografije. S crteža nema: autor („Redakcija AhiBizza"), podnaslovi u
  tekstu, kartica s djelatnostima u blizini i „Najčitanije" (nema brojanja čitanja) **[novo]**.
- **Pomoć i tekstovi [urađeno 26. 11. 2026.]:** po crtežima Centar za pomoć, Česta pitanja,
  Kontakt, O nama i Pravilnik. Pomoć: oznake (Pomoć, Česta pitanja, Kontakt), pitanje s kratkim
  odgovorom, teme, česta pitanja koja se otvaraju jedno po jedno, kontakt sa zahtjevom podršci i
  emailom, pa redovi prema blogu, pravilima, privatnosti i prijavi sadržaja. Pravila zajednice su
  numerisana, privatnost je isti tekst s „Nazad" i „Piši podršci". Tekstovi su isti kao prije. S
  crteža nema: brojevi odgovora po temi, uputstvo korak po korak i asistent (čeka odluku o Ahi
  botu), slika uz poruku podršci, datum zadnje izmjene pravila, te ekrani brisanja (brisanje
  naloga ostaje zahtjev podršci, brisanje djelatnosti je u „Moja djelatnost") **[novo]**.
- **Landing stranica i plaćanje na webu [zadatak vlasnika od 26. 11. 2026., čeka crtež]:** kad
  nacrtani ekrani budu urađeni, prvo se crta pa gradi web landing stranica: šta je AhiBizz, šta sve
  nudi, opisi, i jedan ulaz u AhiBizz za korištenje preko weba. Biće i native aplikacija. Plaćanje
  je na početku samo na webu, ne u native aplikaciji; kupljen paket se automatski vidi u
  aplikaciji. Stvarno naplaćivanje se ne uključuje bez posebne odluke vlasnika i izbora načina
  plaćanja **[novo]**.
- **Stranica „u izradi” [urađeno 26. 11. 2026., isključeno pa ponovo uključeno 29. 11. 2026.]:**
  po crtežu „U izradi”. Vlasnik je 29. 11. 2026. ujutro aplikaciju otvorio svima, a isti dan
  odlučio da je zatvori do otvaranja, bez upisanog dana. Dok je zatvorena:
  - Gost vidi predstavljanje: web početnu `/`, `/ekosistem`, `/zajednica` i `/investment`
    (s prijavom investitora), prijavu,
    registraciju, zaboravljenu i novu lozinku, privatnost, pravila zajednice, uputstvo za
    brisanje naloga, izbor jezika i pomoć s kontakt formom. Sa svake druge stranice (početna
    imenika, pretraga, karta, Reels, blog, djelatnosti, ljudi, „O nama”, nalog, administracija)
    aplikacija ga preusmjeri na `/uskoro` i pamti kuda je krenuo.
  - Na web početnoj glavno dugme je „Registruj se”, drugo „Prijava”, a kratka rečenica kaže:
    „Otvaramo uskoro. Registruj se i javljamo ti emailom kad otvorimo.” U podnožju nema „O nama”
    ni „Podrži AhiBizz”. Odgovor o aplikaciji za telefon kaže da stiže nakon otvaranja weba, a
    na stranici „AHI ekosistem” AhiBizz nosi „Uskoro” umjesto „Radi”. Te dvije rečenice su
    prilagođene uz ovu izmjenu i čekaju potvrdu vlasnika.
  - Otvorene stranice do kojih gost dođe s web početne (prijava, registracija, lozinka,
    privatnost, pravilnik, brisanje naloga, jezik, pomoć) stoje u zaglavlju i podnožju web
    početne, a ne u okviru aplikacije: nema menija, donje trake ni linkova u zatvorene stranice.
    Na telefonu prijava, registracija i izbor jezika ostaju bez zaglavlja, kao na crtežu. Pomoć
    ne nudi „Vodiči na blogu” ni linkove u nalog. Opis stranice „AHI ekosistem” za pretraživače
    kaže isto što i stranica: da AhiBizz otvaramo uskoro.
  - `/uskoro` za gosta: logo, znak sa svjetlom po rubu i zlatnikom, „Uskoro otvaramo”, dugmad
    „Registruj se” i „Prijava” (prijava nosi odredište na koje je krenuo) i izbor jezika. Bez
    upisanog dana nema ni datuma ni odbrojavanja. Kad je dan upisan, stoje i odbrojavanje u
    danima, satima, minutama i sekundama i dan otvaranja po sarajevskom vremenu, a stranica se u
    taj čas sama osvježi i odvede posjetioca kuda je krenuo.
  - Ko se registruje i prijavi, ne ulazi u aplikaciju prije otvaranja: svaka stranica aplikacije
    vodi ga na `/uskoro`, gdje piše „Nalog je napravljen. Javljamo ti emailom kad otvorimo.”, uz
    „Odjavi se”, izbor jezika i „Brisanje naloga”. Registracija, potvrda emaila, ručno odobrenje,
    oporavak lozinke i prijava Google nalogom rade kao i prije.
  - U aplikaciju ulazi samo administracija: odobren nalog s potvrđenim emailom koji ima ulogu
    administratora (`role='owner'`) ili oznaku osnivača (`founder`). Za nju sve radi kao kad je
    aplikacija otvorena. Prijavljuje se na `/prijava?administracija=1`; ko krene na
    `/administracija`, na `/uskoro` pod „Prijava” dobije taj obrazac.
  - Instalirana aplikacija (`/?source=pwa`) i Play izdanje prate isto pravilo. Interfejsi pod
    `/api` nisu obuhvaćeni, pa native aplikacija koja ih čita i dalje vidi imenik; prijava kroz
    nju završava na `/uskoro`, bez riječi o aplikaciji (prihvaćeno: aplikacija za telefon dolazi
    poslije).
  - Otvaranje je jedna izmjena: `closedUntilOpening = false` u `src/lib/opening.ts` (nova
    verzija) ili postavka servera `AHIBIZZ_OPENING_AT=off` (bez nove verzije). Upisan dan
    (`openingAt` ili čas u istoj postavci) otvara sam u taj čas; `AHIBIZZ_OPENING_AT=closed`
    zatvara bez dana.
  - Otvaranje nikome ne šalje poruku. Javljanje registrovanima je poseban, namjeran korak:
    email „AhiBizz je otvoren” na `/administracija/otvaranje` **[izgrađeno 30. 11. 2026., ekran
    nije crtan; ništa nije poslano]**. Ne pokreće se bez odluke vlasnika, a dok je aplikacija
    zatvorena server ga odbija („Prvo otvori aplikaciju. Dok je zatvorena, ovaj email se ne
    šalje.”), da niko ne dobije link u zatvorenu aplikaciju.
    - Primaoci: svaki nalog koji nije obrisan, suspendovan ni administracija (uloga
      administratora, osnivač, nalog „AhiBizz administracija”), napravljen prije prvog slanja, a
      email mu je potvrđen ili je došao iz uvoza pretprijava. Nalog iz uvoza čiji je email
      datoteka zadržala ne dobija ga dok se adresa ne potvrdi. Ko se sam registrovao, a email nije
      potvrdio, dobija ga u obliku potvrde (ispod). Svaka osoba ga dobija jednom.
    - Tri oblika, po nalogu: **sa lozinkom** (lozinka ili Google) dugme „Prijavi se” na
      `/prijava`; **bez lozinke** (uvezeni nalozi i svako bez lozinke i bez Googlea) dugme
      „Postavi lozinku” sa stvarnim linkom za oporavak napravljenim za taj nalog, istim kao
      „Zaboravljena lozinka”, koji vrijedi 1 sat („Link vrijedi 1 sat. Ako istekne, koristi
      Zaboravljena lozinka na stranici za prijavu.”), a nalog iz uvoza čita i da postavljanjem
      lozinke potvrđuje adresu; **email nije potvrđen** dugme „Potvrdi email” s linkom potvrde
      biblioteke za prijavu (1 sat), bez imena i djelatnosti, jer adresa nije dokazana. Nalog
      koji čeka odobrenje čita da administracija ručno odobrava naloge i da stiže email kad se
      odobri, bez roka; aplikacija odbija prijavu dok nalog nije odobren, pa oblik sa lozinkom
      tada nema dugme „Prijavi se” nego kaže da se tada može prijaviti, a oblik bez lozinke kaže
      „Postavi lozinku sada; prijava radi kad nalog bude odobren.”. Oblik potvrde ne govori ništa
      o odobrenju. Pretprijavljen nalog čita i svoje pripremljene djelatnosti po nazivu.
      Nema datuma, cijena, paketa, verifikacije ni ulaganja.
    - Ekran: broj primalaca po oblicima i koliko ih čeka odobrenje, ukupno i poslano,
      „Pogledaj email” za svaki oblik (`/administracija/emailovi`), dugme „Pošalji email o
      otvaranju” s potvrdom na stranici. Jedan pritisak šalje najviše 10, stranica pita ponovo dok
      ima koga; neuspjelo slanje može se ponoviti novim pritiskom nakon 2 minute (ništa ne šalje
      samo), a ekran pokazuje kome je poslano i kome nije. Slanje je „najmanje jednom”
      (izgubljen odgovor poštanskog servera može dati dva primjerka s istim Message-ID); zato
      link za lozinku iz neuspjelog pokušaja ostaje važeći do isteka.
    - Odluka (zadano rješenje iz zadatka): ko se sam registrovao, a nije potvrdio adresu, dobija
      oblik potvrde, jer je tražio nalog. Ostaje rizik koji ima i potvrda poslije registracije:
      ako vlasnik adrese potvrdi tuđu registraciju, lozinka registranta vrijedi. Poruka kaže „Ako
      nalog nije tvoj, zanemari ovu poruku.”. Ako vlasnik ne želi taj rizik, te naloge treba
      izostaviti (mogu tražiti novu potvrdu na `/prijava`).
  - Email administraciji kad nalog čeka odobrenje **[izgrađeno 30. 11. 2026.]**: kad nalog
    obične osobe ima potvrđenu adresu i čeka odobrenje, administracija dobija email „Nalozi
    čekaju odobrenje — AhiBizz” s imenima novih naloga (bez adresa i drugih podataka), ukupnim
    brojem koji čeka i dugmetom „Pregledaj naloge” na `/administracija?odjeljak=odobrenja`.
    Prima ga svaki odobren nalog administracije s potvrđenom adresom: nalog s ulogom
    administratora („AhiBizz administracija”, ili vlasnikov lični nalog dok predaja nije
    urađena) i vlasnikov lični nalog s oznakom osnivača. Najviše jedan email na 10 minuta po
    nalogu, do 20 imena u njemu; ostali stižu u sljedećem. Svaki nalog se jednom primaocu
    imenuje samo jednom. Nalozi koje je napravio uvoz pretprijava se ne imenuju, samo se broje
    u ukupno. Ime se piše kako je upisano, ali riječ koja liči na adresu ili link (sadrži „@”,
    „://” ili „www.”) zamjenjuje se s „…”. Ako proces stane baš između slanja i zapisa, ista
    imena mogu doći još jednom, ali ne prije 10 minuta. Šalje ga pozadinski posao koji gleda jednom u minuti, i dok je aplikacija
    zatvorena.
  - Gosta bez kolačića sesije preusmjerava `src/proxy.ts`, običnim preusmjerenjem (prva objava
    26. 11. 2026. je stranicu prikazivala na istoj adresi i na živom serveru gostima vratila
    grešku). Ko nosi kolačić, o njemu odlučuje server na stranici (`src/server/opening-gate.ts`),
    koji čita nalog iz baze. CI oboje provjerava i iza ulazne zaštite **[novo]**.
- **Poruke [urađeno 25. 11. 2026.]:** po crtežima Poruke i Razgovor. Lista: naslov s brojem
  nepročitanih razgovora, pretraga, tri oznake (Lično, Moje djelatnosti, Nepročitani) i razgovori
  u jednoj kartici; vrijeme je sat za danas, zatim „jučer”, dan u sedmici, pa datum. Razgovor:
  okrugli balončići (vlastiti u boji akcenta), vrijeme ispod grupe poruka, „Danas” i „Jučer” iznad
  dana, okruglo polje za pisanje i okruglo dugme za slanje. Na telefonu su Poruke ekran za sebe,
  bez zaglavlja stranice. S crteža još nema: prilozi (dokument, lokacija), poziv i profil u
  zaglavlju razgovora, „Odgovara za oko 1 h”, kvačice „pročitano”, jedna lista „Sve” za lične i
  poslovne razgovore zajedno, te vlasnikovi brzi odgovori i oznaka „nove poruke” u razgovoru, jer
  podatak ili funkcija još ne postoji **[novo]**.
- **Zamućenje** samo na slojevima koji leže preko sadržaja: donja traka, meni, listovi koji
  izlaze odozdo, prelaz pri zamjeni slike. Ne na karticama.
- **Pokret:** kratak (150–250 ms) i sa svrhom. Tačkice za „učitavam” i za „novo”.
- **Jedan skup komponenti** (dugme, polje, kartica, lista, list odozdo, značka) na koji se sele svi
  ekrani; bez toga isti element i dalje izgleda drugačije od ekrana do ekrana.
- Ekrani koje svaka aplikacija mora imati, a kod nas su nedovršeni: prvi koraci nakon prve prijave,
  prazna stanja, greška, bez mreže, učitavanje.

## 9a. Odvojena administracija i osnivač

Odluka vlasnika od 26. 11. 2026:

- **Administracija ima svoj nalog**, „AhiBizz administracija“ (administracija@ahibizz.com; na prijavi se može upisati i `administrator`). Taj nalog odobrava naloge, objavljuje i odlučuje.
- **Lični nalog osnivača je običan nalog** s oznakom „Osnivač AhiBizza“ (krunica, akcent oko fotografije na javnom profilu). Oznaka je uloga, a ne verifikacija.
- **Bez ograničenja:** osnivač drži djelatnosti i objavljuje reelse koliko hoće. Administracija isto objavljuje reelse koliko hoće, u jednom danu također.
- **Kako se odvaja** (Sistem → Ko vodi administraciju):
  1. Osnivač, dok još ima ulogu vlasnika, napravi nalog.
  2. Lozinku bira sam, na jednokratnom linku koji vrijedi sat vremena. Lozinku nikad ne pravi ni ne vidi niko drugi.
  3. Doda taj nalog na uređaj (Prebaci nalog → Dodaj nalog).
  4. Kao administracija pritisne „Završi odvajanje“.
- Svaki korak ostaje zabilježen (auth_account_audit). Migracija je 0059.

## 9b. Bedževi uspjeha

Odluka vlasnika od 19. 12. 2026. (prijedlog prihvaćen riječju „može”; crteži 29 i 45 na platnu
„AhiBizz Play: tok od prvog pokretanja”). Pragovi su namjerno niski dok je zajednica mala.

**Bedževi djelatnosti** (bronza → srebro → zlato):

| Bedž | Bronza | Srebro | Zlato | Kako se broji |
|---|---|---|---|---|
| Top recenzije | 4,5+ uz 10 recenzija | 4,7+ uz 40 | 4,8+ uz 100 | samo recenzije potvrđenih termina ili kupovina; prosjek zadnjih 12 mjeseci |
| Top saradnje | 3 preporuke partnera | 10 | 20 | samo potvrđene saradnje; jedan partner se broji jednom |
| Brz odgovor | prvi odgovor u roku od 24 h | 4 h | 1 h | medijan prvog odgovora na poruke i zahtjeve, zadnjih 30 dana, najmanje 10 upita |
| Tačan kao sat | 25 termina bez otkaza s njegove strane | 50 | 100 | otkaz kupca se ne računa |
| Omiljena | 50 sačuvanih | 200 | 500 | različiti članovi |
| Najposjećenija (mjesečni) | — | — | 1. u gradu i kategoriji | jedinstveni posjetioci u kalendarskom mjesecu; vidi se do kraja sljedećeg mjeseca |

**Bedževi člana:** Rani član (prvih 1.000 odobrenih naloga), Potpun profil (slika, opis, grad),
Recenzent (3 recenzije; srebro 10, zlato 25). „Top ocjena” kao bedž člana otpada: isto mjeri
„Top recenzije” na djelatnosti. Danas uživo (`src/lib/badges.ts`) Recenzent traži 10 recenzija
bez nivoa, a „Top ocjena” (4,7 uz 20) je bedž člana; to se mijenja kad se gradi ova faza.

**Pravila:**
- Bedž se ne kupuje i ne dolazi s članarinom. Nije oznaka provjere ni Halal.
- Računa se automatski, jednom dnevno.
- Ko padne ispod praga ima mjesec dana da ga vrati; inače nivo pada, a u povijesti ostaje „osvojen u …”.
- Administracija može oduzeti bedž kad vidi namještanje (lažne recenzije, međusobne preporuke).

**Redoslijed:** prvi talas Rani član, Potpun profil, Top recenzije i Brz odgovor. Drugi talas
Top saradnje (kad se izgradi potvrda saradnje), Tačan kao sat, Omiljena i Najposjećenija (kad
bude dovoljno podataka po gradu).

**Stanje na serveru (19. 12. 2026., migracije 0114 i 0115):** izgrađeni su nivoi, dnevno brojanje,
mjesec dana za povratak, povijest i oduzimanje. Po nalogu vlasnika od 19. 12. 2026. da svaki
nacrtani bedž postoji i radi, dnevno brojanje broji svih šest bedževa djelatnosti; talasa više
nema („Redoslijed” iznad ostaje kao zapis prvobitnog plana).

**Najposjećenija (migracija 0115):** samo zlato. Drži je djelatnost s najviše jedinstvenih
posjetilaca u prošlom kalendarskom mjesecu (sat Sarajeva) među javnim djelatnostima istog grada i
iste glavne kategorije; isti broj dijeli prvo mjesto. Posjetilac je prijavljen, odobren član koji
je otvorio djelatnost, jednom u mjesecu; vlasnik i gosti se ne broje. Bedž se dodjeljuje prvim
dnevnim brojanjem u mjesecu i vidi se do prvog brojanja sljedećeg mjeseca; tada se gubi odmah,
bez mjesec dana za povratak, i ostaje u povijesti. Za to baza čuva jedan red po (djelatnost,
mjesec, član), bez dana, sata, IP adrese i uređaja, za tekući i prošli mjesec; starije briše
dnevno brojanje (`docs/handover/PRIVATNOST.md`). Uzeto bez posebne odluke, [pitanje] vlasniku:
nema najmanjeg broja posjetilaca (jedan posjetilac je dovoljan gdje nema drugih u gradu i
kategoriji); grad se poredi kako je upisan (bez razlike u velikim slovima i razmacima na krajevima);
kategorija je glavna kategorija, ne potkategorija; djelatnost bez grada ne učestvuje.
„Potvrđena” recenzija znači: član je kod te djelatnosti imao održan termin, potvrđen najam ili
smještaj, iskorištenu akciju ili popust na kasi, ili dokaz koji je administracija prihvatila.

## 9c. Oglasi za posao

Odluke vlasnika od 19. 12. 2026. Crteži 39–42 na platnu „AhiBizz Play: tok od prvog pokretanja”.

- **Dvije strane:** djelatnost objavljuje oglas („Tražim uposlenika”), a član objavi profil za
  posao („Tražim posao”).
- **Oglasi su besplatni.** Ne troše kredite i nemaju granicu po članarini.
- **Profil za posao vide svi članovi**, ne samo vlasnici djelatnosti.
- **Član bez djelatnosti:** pri registraciji može izabrati „Tražim posao”. Dobija običan nalog s
  profilom za posao i ne mora dodavati djelatnost.
- **Ekrani:** Poslovi (lista oglasa i ljudi koji traže posao), Oglas, Prijava poslana, Novi oglas,
  Kandidati (vlasnik vidi ko se prijavio), Profil za posao, Moje prijave. Ulaz je iz menija „Više”
  i s profila.

## 9d. Saradnja i ocjena partnera

Odluke vlasnika od 19. 12. 2026. Crteži 43–44.

- **Potvrda saradnje:** kad djelatnost upiše partnera koji je na AhiBizzu (npr. dobavljača
  mesa), partner dobije obavijest „Potvrdi saradnju” i potvrdi ili odbije. Bez potvrde partner
  se ne prikazuje.
- **Važi za svaku saradnju** između djelatnosti, ne samo za dobavljače mesa.
- **Saradnje:** potvrđene saradnje su na listi „Saradnje” kod vlasnika i javno na stranici
  djelatnosti (kartica „Partneri”).
- **Ocjena partnera:** svaka strana potvrđene saradnje može ocijeniti drugu (ocjena i „preporučujem
  saradnju”). Ocjena partnera je odvojena od recenzija kupaca i ne ulazi u njihov prosjek.
- **Ocjene partnera vide svi**, na stranici djelatnosti.
- Preporuke partnera broje se za bedž „Top saradnje” (dio 9b).
- Saradnja i ocjena partnera nisu oznaka provjere ni Halal, i ne dolaze s članarinom.

## 9e. Obraćanje: brat ili sestra

Odluka vlasnika od 19. 12. 2026: aplikacija pita kako da se obraća osobi, „Brat” ili „Sestra”.

- Pita se na registraciji, iznad „Nastavi s Googleom”, pa važi za oba načina. Vlasnik je rekao
  „na 6b”, ali dobrodošlica 6a dolazi prije 6b i već treba rod.
- Služi samo za tekst („Dobro došao” / „Dobro došla”, „Član” / „Članica”). Ništa ne daje i ništa
  ne provjerava, i ne uključuje „Pogodnosti za sestre” (to ostaje poseban prekidač).
- Dok nije izabrano (stari nalozi), tekst je neutralan.
- Čuva se kao izbor naloga `addressAs` (migracija 0111) i ide u izvoz podataka.

## 10. Redoslijed gradnje

Svaka faza završava nečim što se vidi i može probati.

1. Paketi i granice u modelu, novi kostur profila i sređene postavke (urađeno 25. 11. 2026.).
   Iz ove faze ostaju aktivne prijave po uređajima i zadnji razgovori na pregledu.
2. Tok dodavanja djelatnosti s lokacijom i PIN-om; nova lista kategorija.
3. Jelovnik i porijeklo mesa; vezivanje vozila i soba u tok.
4. Prikupljanje analitike i prikaz po paketu; broj Reelsa po paketu.
5. Verifikacija iz postavki i značke.
6. Sponzorisano po novom modelu, s rezultatima.
7. Naplata na webu.

Zajedničke komponente i izgled grade se uz prvu fazu i koriste u svim ostalim.

## 11. Šta čeka odluku vlasnika

1. Od kada teče besplatnih 12 mjeseci Basica, i šta biva s djelatnošću kad isteknu bez uplate.
2. Postoji li godišnja uplata s popustom i obaveza od 12 mjeseci za Startup i Business.
3. ~~Mjesta, trajanja i cijene za „Sponzorisano”.~~ Odlučeno 7. 12. 2026. (dio 6).
4. Tačan spisak potkategorija.
5. Primjeri animacija koje vlasnik želi poslati kao uzor.
6. Da li vlastitu naslovnu sliku profila dobijaju svi paketi.
7. Reels: ostaje li prikaz od 24 sata (sedmica počinje u ponedjeljak, kako je nacrtano).
8. Pogodnosti za sestre: djelatnost na listi dopuštenih („Studio Lana · Djelatnost” na nacrtu)
   nije izgrađena, jer djelatnost ne može pisati prva. Ostaje li tako?
9. Pogodnosti za sestre: filter „Vlasnica je sestra” vide samo nalozi s uključenim prekidačem, a oznaku
   na kartici vide svi. Oznaku može uključiti svaki vlasnik, bez provjere; zloupotrebu uklanja
   samo administracija.
10. Pogodnosti za sestre: prevodi za „sestra” i ženski rod na engleskom, njemačkom, arapskom i
    turskom čekaju pregled vlasnika. Native aplikacija dobija svoje ekrane poslije weba.
