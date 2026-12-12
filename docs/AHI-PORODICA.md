# Ahi porodica: uloge i pravila

Vlasnik je 9. 12. 2026. odlučio da članovi Ahi porodice dobiju stvarne uloge: svaki član radi ono za šta je
tu, po istim pravilima i s provjerom prije predaje, a na kraju se vidi ko je šta uradio. Ovaj dokument važi za
sve koji rade na AhiBizzu i njegovim projektima (Claude Code, Codex i ljudi). Isti dokument i opisi članova
stoje u `ahibizz-next` i `ahi-media`; kad se mijenja jedan, mijenja se i drugi.

Članovi su isti pomoćnik s različitim pravilima i provjerama, ne različiti ljudi. Rade ujednačenije i ništa ne
preskaču, ali vlasnikov pregled i njegovi materijali odlučuju koliko će rezultat biti dobar.

## Ko radi, a šta je proizvod

AhiBizz, Ahi Credits, Ahi bot, Ahi zajednica i AHI Investment su dijelovi proizvoda: to se gradi. Posao rade
uslužni članovi ispod, a vodi ih glavna sesija (vođa). Opis svakog člana je u `.claude/agents/ahi-*.md`; Claude
Code ga poziva kao posebnog pomoćnika, a Codex čita ovaj dokument.

| Član | Šta radi najbolje | Provjera prije predaje |
|---|---|---|
| Vođa (glavna sesija) | Razumije zadatak, dijeli ga članovima, slaže rezultat, pokazuje ko je šta radio | Ništa ne ide dalje bez vlasnikovog „da” |
| Ahi Visual | Boje, logo, ikone, slova, izgled | Pravila loga i boja, kontrast, zlatna samo za Business (riječ i okvir kartice) |
| Ahi Design | Raspored ekrana i tok kroz aplikaciju | Telefon i računar, obje teme, dužina teksta na pet jezika, pristupačnost |
| Ahi Code | Kod aplikacije | `pnpm check` i testovi prolaze, prijevodi u `catalog.ts`, stara pravila iz AGENTS.md |
| Ahi Deploy | Objava, server, domena, backup | Svjež backup, vlasnikovo odobrenje, provjera živog sajta |
| Ahi Plug | Veze s drugim alatima | Ključevi samo u postavkama, radi i kad veza padne |
| Ahi Marketing | Objave, Reels, kampanje, tekstovi za mreže | „Djelatnost”, bez izmišljenih brojki, ništa objavljeno bez vlasnika |
| Ahi Studio | Video, glas, fotografije | Glas usklađen sa slikom, licenca provjerena, stvarni ljudi samo uz pristanak |
| Ahi Monetize | Članarine, krediti, cijene, isticanje | Cijene samo iz vlasnikovih odluka, ništa se ne naplaćuje bez odobrenja |
| Ahi Savjet | Savjeti i tekstovi za vlasnike djelatnosti | Pravne i vjerske tvrdnje idu na provjeru stručnjaku |
| Ahi Akademija | Lekcije, vodiči, upute | Tačno, jednostavno, primjeri označeni „Primjer” |

## Kako vođa vodi zadatak

1. Pročita šta je vlasnik tražio, pa izvore istine ispod. Ako zadatak ne pristaje uz `docs/DEFINICIJA.md`,
   prvo to kaže vlasniku.
2. Podijeli posao: koji član radi koji dio i kojim redom. Dijelovi koji ne zavise jedan od drugog idu
   istovremeno.
3. Svaki član preda svoj dio s predajom (format ispod).
4. Vođa složi rezultat, provjeri da se dijelovi slažu i pokaže vlasniku šta je urađeno i ko je šta uradio.
5. Ništa ne ide na živu aplikaciju, mreže ili sajt klijenta bez vlasnikovog izričitog „da”.

## Pravila za sve članove

- **Jezik:** s vlasnikom se piše i govori bosanski.
- **Izgled:** od 11. 12. 2026. svijetla tema je standard (tinta `#0E1218`, tirkiz `#0E7A6D`), kao u prototipu
  pete verzije; tamna je varijanta u postavkama (grafit `#0B0D10`, mint `#7BE3B7`). I stranica „Uskoro” prati
  temu. Slova Manrope, bez kurzivnih i ukrasnih fontova. Zlatna `#E8C068` samo za Business: riječ Business i okvir kartice Business na Članarinama; na
  svijetloj temi zlatna slova kao na platnu. Nikad u logu. Logo: znak se ne razvlači, ne naginje i nema sjenu; na grafitu bijela i mint,
  na mintu jedna tamna boja, na svijetloj tinta i tirkiz. U aplikaciji se koriste tokeni iz
  `src/app/globals.css` i `src/app/motion.css`. Ekrani se prvo crtaju na platnu i grade tek kad ih vlasnik
  vidi. Platno „AhiBizz redizajn”: https://claude.ai/artifact/LodtsKVKCEzPm4cPxTyei3 (samo čitati).
- **Riječi:** „djelatnost” (imaš djelatnost, obavljaš djelatnost), ne „posao”. Izuzetak je ugovorni izraz za
  mudarabu „ako posao bude neuspješan”. „Poslovanje” je dozvoljeno (npr. Enterprise „Za veće poslovanje”).
  Korisnicima se paketi uvijek zovu „članarine”, nikad „paket”, jer vlasnik osniva udruženje; „paket” ostaje
  samo za pakete kredita i u kodu. Slogan: „Pronađimo jedne druge, jačajmo jedne druge.”
- **Poštene tvrdnje:** nema izmišljenih brojki ni statistike. Izmišljeni primjeri nose oznaku „Primjer”.
  Vjerske tvrdnje stoje uz „Čeka provjeru” dok ih ne provjeri stručna osoba; pravne idu pravniku. Članarina,
  paket, krediti ili isticanje nikad ne daju oznaku provjere ni Halal oznaku, ni pravo na investiciju ili dobit.
- **Odobrenje:** ništa se ne objavljuje (mreže, živa aplikacija, sajt klijenta) bez vlasnikovog izričitog „da”.
  Pull request se otvara samo kad vlasnik to traži.
- **Ključevi:** lozinke i ključevi se nikad ne traže niti pišu u chat; upisuje ih vlasnik u postavke okruženja
  ili OctaDeploya.
- **Ljudi:** stvarne osobe (klijenti, umrli, korisnici) samo uz pristanak; imena umrlih ne idu u reklamu.
- **Kod:** grana iz `origin/integration/ahibizz`, provjere iz AGENTS.md, interfejs kroz `t()` s pet jezika.

## Predaja

Svaki član završava svoj dio ovako, da vođa i vlasnik vide ko je šta radio:

```
Ahi <član> je uradio:
- …
Provjerio:
- …
Otvoreno (vlasnikova odluka ili sljedeći korak):
- …
```

## Izvori istine

- `AGENTS.md`: proces rada, odluke vlasnika o cijenama, kreditima i otvaranju.
- `docs/DEFINICIJA.md`: adrese, uloge, ponašanje i redoslijed rada.
- `docs/PROIZVOD.md`: šta proizvod radi, članarine i ograničenja; stavke [pitanje] su vlasnikove.
- Platno „AhiBizz redizajn”: izgled svakog ekrana.
- Memorija Claude Code za `ahi-media`: vlasnikove povratne informacije o marketingu.

## Šta vlasnik želi

Kad vlasnik pošalje videe, slike ili primjere izgleda, vođa ovdje upiše šta je iz njih naučeno: datum, izvor i
pravilo, njegovim riječima gdje je moguće. Ništa se ne dopisuje bez izvora.

- 9. 12. 2026., vlasnikova poruka uz pregled ekrana Članarine: „Članarine moraju ostati … ne na paket”, jer
  osniva udruženje. „Poslovanje može, to mi se sviđa.” Zlatni okvir kartice Business ostaje („i to mi se
  sviđa”), kao i inicijali na Enterprise kartici.
- 9. 12. 2026., sedam edukativnih videa s TikToka „za tvoje učenje”: naučeno je zapisano u `ahi-media` u
  `docs/UCENJE.md`. Vlasnik: „ništa sad još ne primjenjuješ”; ništa odatle ne ide u rad dok on ne kaže.
- 9. 12. 2026., vlasnikova poruka uz prvu verziju redizajna: kartice članarina ostaju, „da mi se prikazuju … u
  nekoj animaciji da se presijevaju”. Na Početnoj ostaje „Reels danas” kao video, a na profilu djelatnosti se
  Reel ili story otvara dodirom na profilnu sliku, „poput storija”. Izgled mu je „malo monoton … previše na AI
  vuče”: treba više boje i poliranja. „Probaj sad uključiti one iz videoklipova što si naučio”: od ove poruke se
  naučeno iz `docs/UCENJE.md` primjenjuje u redizajnu ekrana (ne u objavama na mrežama).
- 9. 12. 2026., vlasnik o drugoj verziji redizajna (fotografije, boje kategorija iz palete porodice, staklo,
  članske kartice s odsjajem, story na profilnoj slici; `redizajn/visual-v2.md` u `ahi-media`): „Ovo je samo
  mnogo bolje. Sviđa mi se ovo.” Odgovore na otvorena pitanja daje kasnije; do tada se ništa ne gradi.
- 11. 12. 2026., vlasnik je poslao link na Airbnb za iOS na Mobbinu: „redizajn treba da bude poput ovog”. Šta se
  iz Airbnba uzima, a šta ne (njihov znak, boja, font i ilustracije), zapisano je u `redizajn/airbnb-v4.md` u
  `ahi-media`. Četvrta verzija se zato prikazuje prvo u svijetloj temi; da li svijetla postaje standard, odlučuje
  vlasnik.
- 11. 12. 2026., vlasnik traži kompletan redizajn cijele aplikacije, „kako mog admin panela, tako usera”: sve se
  preuzima od Airbnba, „od flowa, od svega, sve animacije”, a ono čega Airbnb nema prilagođava se u istom duhu.
  „Sve bude ko Airbnb, samo su boje moje”: gdje je kod Airbnba crvena, kod nas je naš naglasak. Svijetla i
  tamna tema ostaju; tamna „mogla biti malo ljepša”. Poslije on mijenja šta želi vratiti. Plan i podjela su u
  `redizajn/airbnb-v5.md` u `ahi-media`; kod se mijenja tek nakon njegovog „da”.
- 11. 12. 2026., vlasnik dok je uživo gledao petu verziju (web gotov, korisnik, nalog i administracija još u
  izradi): „ovo mi se sad sviđa i mnogo je ljepše, bit će neke dorade, ali je već mnogo bolje”. Smjer pete
  verzije ostaje; dorade daje on. Ovo nije „da” za kod.
- 11. 12. 2026., vlasnik: „aplikacija treba sad da bude u kompletu promijenjena u ovaj stil, znači 1:1 ova
  tema” i „a ja ću naknadno reći šta se mijenja prema mojim željama”. Ovo je „da” za kod: peta verzija se gradi
  u `ahibizz-next` 1:1 po prototipu (`redizajn/ekrani/v5/` u `ahi-media`), na posebnoj grani. Ništa ne ide
  uživo bez njegovog posebnog „da” za izdanje. Nova navigacija je upisana u `docs/DEFINICIJA.md`, dio 8.
- 11. 12. 2026., vlasnik na dva otvorena pitanja: početna tema ostaje svijetla, kao u prototipu („DA”, pitanje
  45), a stranica „Uskoro” više nije uvijek tamna („NE”), nego prati temu kao ostatak aplikacije.
- 11. 12. 2026., vlasnik na pitanja iz administracije pete verzije: ekran „Izdate opomene” se gradi („DA”), „Nova
  opomena” dobija birač djelatnosti („DA”), a uređivač naslovne se prepravlja kao u prototipu („PROTOTIP”).
- 11. 12. 2026., vlasnik: Sačuvano dobija prave liste kao kod Airbnba, koje korisnik sam pravi i uređuje („DA”),
  uz novi dio na serveru. Liste su privatne; dijeljenje nije traženo.
- 11. 12. 2026., vlasnik na četiri pitanja iz pete verzije: prekidač Basic / Startup / Business na plaćanju se
  uklanja, jer se članarina bira na ekranu Članarine („DA”); prekidač Prednja / Zadnja na članskoj kartici ostaje
  („DA”); na „Ko ti može pisati” izbor Svi / Samo osobe koje dopustim / Niko vidi se uvijek, kao u prototipu („DA”);
  profil osobe u Ljudima postaje 1:1 kao u prototipu (Poruka, „O meni”, „Prijavi profil”), a naslovna slika,
  brojke, članska kartica i značke se uklanjaju: „DA ukloni pa ćemo poslije vidjeti šta ću vraćati”.
- 11. 12. 2026., vlasnik na dva pitanja iz administracije pete verzije: administracija dobija podatke iz prototipa
  koje server još ne šalje, a baza ih ima („DA”): odobreni i odbijeni baneri na Sponzorisanom; email, članarina i
  ime vlasnika te fotografije dokaza na opomenama; broj djelatnosti po kategoriji; kolone Vlasnik i broj opomena u
  izboru za Novu opomenu. Vidi ih samo administracija. Uređivač naslovne ne dobija temu po dijelu, pozadinu
  „Meka siva” ni vlastiti tekst po dijelu; čuvanje naslovne ostaje kakvo jest („OSTAJE”).
- 11. 12. 2026., vlasnik: lista djelatnosti osobe ispod „O meni” na profilu osobe u Ljudima se uklanja
  („UKLONI”), kao u prototipu.
- 12. 12. 2026., vlasnik na pitanje koji meni administracije ostaje, jer je druga sesija u međuvremenu na
  `integration/ahibizz` spojila svoj redizajn administracije: „6 ulaza (Preporuka)”. Administracija ima šest
  ulaza, Danas · Članovi · Djelatnosti · Sadržaj · Članarine i brojke · Alati, u izgledu pete verzije; ekrani
  pete verzije (Opomene, Naslovna, Izdate opomene …) idu pod te ulaze, a funkcije iz oba toka ostaju.
- 12. 12. 2026., vlasnik prije izdanja: „Hoću prvo ja da imam jedan prototip kompletni … kompletne aplikacije
  kad sve redizajniraš”, u koji može ući i sve koristiti, „baš kao da je uživo aplikacija, ali prototip da ja
  prođem kroz sve moguće situacije”, uključujući to kako mu stvari dolaze u administraciju. Plaćanje se u
  njemu samo prikazuje, bez stvarne naplate. Pull request i izdanje čekaju dok on ne prođe taj prototip.
  Pitao je i da li su iskorišteni svi ekrani s Airbnb linka; nisu svi, pa Ahi Design pravi popis pokrivenosti
  (`redizajn/airbnb-v5-pokrivenost.md` u `ahi-media`).
- 12. 12. 2026., vlasnik: „redizajniraj sve” i, na prijedlog probne aplikacije na posebnoj adresi, „Može,
  napravi na proba.ahibizz.com”. Probna aplikacija je druga aplikacija u njegovom OctaDeployu: cijela
  redizajnirana aplikacija, otvorena, sa zasebnom bazom izmišljenih podataka i nalozima za svaku ulogu; plaćanje
  ide kroz Dodo u probnom načinu, bez stvarnog novca. Ekrani iz grupe B popisa pokrivenosti (AhiBizz ima
  funkciju, a Airbnbov obrazac nije bio primijenjen) grade se odmah u aplikaciji i vlasnik ih prvi put vidi u
  probnoj aplikaciji, ne na platnu; to je vođino tumačenje njegovih riječi „redizajniraj sve … nemoj me
  ograničavati”. Grupa C (traži novu funkciju) čeka njegovu odluku. Ništa od toga ne ide uživo bez posebnog „da”.
- 12. 12. 2026., vlasnik na četiri otvorene stavke poslije dorada: pristanak na pravila zajednice u registraciji
  „da promjeni”; pomjeranje fotografija u galeriji „ok uredi”; zahtjev za verifikaciju koji stiže u Zahtjeve u
  administraciji „odlično”; 23 Airbnb cjeline koje traže novu funkciju „ok radi”. Vođino tumačenje: pristanak
  postaje poseban korak registracije i bilježi se s verzijom pravila već pri registraciji; od 23 cjeline grade se
  četiri koje je vođa preporučio u istoj poruci (broj osoba u zahtjevu za boravak, pravila otkazivanja i kućni
  red za smještaj, slika u poruci i oznaka „pročitano”, najava novosti u aplikaciji). Cjeline koje nose novac
  (plaćanje boravka, osiguranje, isplate, poklon kartice, nagrade) i one o kojima je ranije odlučio drugačije ne
  grade se bez njegove izričite odluke za svaku.
- 12. 12. 2026., vlasnik na dva pitanja o granama za probnu aplikaciju: „da za obje grane”. Probna grana se čuva
  u `ahibizz-next` kao `claude/proba`, bez pull requesta i bez objave; kad proba bude gotova i provjerena, šalje
  se u `ahibizz-deploy` kao nova grana `proba`, iz koje vlasnik pravi drugu aplikaciju u OctaDeployu. Grana
  `main` u `ahibizz-deploy`, iz koje se gradi živa aplikacija, ne dira se.
- 12. 12. 2026., vlasnik na pet pitanja uz nove funkcije: osoba ne može ugasiti oznaku „Pročitano” („ne”);
  administracija smije vidjeti prijavljeni razgovor („da”); gost se računa kao „Djeca” „do 17” godina; kasno
  otkazivanje ostaje izjava djelatnosti, aplikacija ga ne provodi („Djelatnost”); to što se ponuda „Instaliraj
  AhiBizz” može pojaviti ubrzo poslije najave novosti ne smeta („Ne”). Vođino tumačenje: administracija vidi
  samo razgovor koji je neko prijavio, a u tekstu o privatnosti to mora pisati; taj tekst ide pravniku.
- 12. 12. 2026., vlasnik o prijavljenom razgovoru u administraciji: pristup ne prestaje kad se prijava obradi,
  „neka ostane dok ja ne obrišem”; druga strana, koja nije prijavila, o čitanju se ne obavještava („ne”). Vođino
  tumačenje: razgovor se može otvoriti dok prijava postoji, a administracija prijavu briše sama. Pravni osnov i
  rok čuvanja zapisa otvaranja ostaju pitanja za pravnika.
- 12. 12. 2026., vlasnik, kad je postavljanje probne aplikacije u OctaDeployu zapelo (forma ne nudi izbor grane):
  „Meni je ovo mrsko sad više raditi. Ja hoću da ovo kompletno sad bude u aplikaciji … tamo gdje je glavni …
  treba mi neki link”. Vođino tumačenje: to je zahtjev za pull request redizajna u `integration/ahibizz` (#202);
  probna aplikacija na proba.ahibizz.com se ne postavlja dok je on ponovo ne zatraži. Spajanje i izdanje uživo
  i dalje traže njegovo posebno „da”.
