# Sponzorisano (odluka vlasnika 7. 12. 2026.)

Plaćena mjesta prikaza, plaćena Ahi kreditima. Izgrađeno na grani `claude/sponzorisano`
(migracija `0085_sponsored_credits.sql`). Uživo je samo kad su Ahi krediti uključeni
(`creditsOffered()`: naplata uključena, tri proizvoda kredita postavljena, aplikacija otvorena);
inače ekran i interfejs vlasnika ne postoje (404) i ništa se ne mijenja.

## Mjesta i cijene

| Mjesto | `promotion_order.kind` | Cilja | 7 / 14 / 30 dana |
| --- | --- | --- | --- |
| Baner na početnoj | `banner` | grad koji vlasnik izabere, država djelatnosti ili svijet | grad 400 / 700 / 1.200, država 800 / 1.400 / 2.400, svijet 1.200 / 2.100 / 3.600 kredita |
| Prvi u blizini | `nearby` | grad djelatnosti | 150 / 250 / 450 |
| Prvi u kategoriji | `category` | kategorija djelatnosti, u gradu, državi ili svijetu | grad 100 / 180 / 300, država 150 / 270 / 450, svijet 200 / 360 / 600 |
| Prvi u pretrazi | `home` | svi (`*`) | 250 / 450 / 800 |

Cijena se čita iz `promotion_price` u trenutku uključivanja: krediti = `amount_bam_minor / 10`
(1 KM = 10 kredita). Druge liste cijena nema. Cijena koja nije cijeli broj kredita ili red koji
nedostaje gasi ponudu (503 / 404), ne zaokružuje se.

## Pravila

- Uvijek nosi oznaku „Sponzorisano” (kartica u pretrazi i u „U blizini”, red na webu, marker na
  mapi, baner). Nikad ne daje značku verifikacije ni Halal oznaku. „Istaknuto” ostaje samo izbor
  administracije (`home_featured`), a njen besplatni baner (`home_banner`) ostaje kakav je bio.
- Krediti se skidaju kad vlasnik uključi mjesto: red `promotion_order` i red `credit_ledger`
  (`spend`, `entry_key = spend:promotion:<id>`, `promotion_order_id`) upisuju se u istoj
  transakciji, dok je red naloga zaključan. Ponovljen zahtjev s istim `requestId` vraća isti red i
  ne skida ništa (`UNIQUE (owner_id, request_id)`).
- Nedovoljno kredita: odbijeno, ekran kaže „Nedostaje N kredita” i „Kupi kredite”.
- Domet (0131, zahtjev vlasnika 22. 12.; cijene države i svijeta su prijedlog koji vlasnik potvrđuje):
  stoji u `promotion_order.scope_key`: baner `<grad>`, `@country:BA`, `@world`; kategorija
  `<id>@city:<grad>`, `<id>@country:BA`, `<id>` (svijet; tako su i sva mjesta kupljena prije 0131).
  Cijene države i svijeta su u `promotion_reach_price`, grada u `promotion_price`. Uključeno mjesto se
  samo širi: uže ostaje do kraja, šire se plaća posebno. Zahtjev bez dometa (stara aplikacija) je grad.
  Ko nije izabrao grad, gleda iz grada i države s profila; gost bez grada iz BiH.
- Kapacitet je pravilo iz 0054, posebno za svaki domet: baner 5 po gradu (0124, odluka vlasnika 19. 12.; stari baner bez
  grada 1), „Prvi u pretrazi” 6, ostala 3 istovremeno po gradu ili kategoriji. Pun: „Ovo mjesto je trenutno zauzeto do {datum}.” (najraniji kraj), a ako se
  odbijanje desi tek u okidaču baze, bez datuma.
- Jedno mjesto iste vrste po djelatnosti dok traje.
- Baner: slika JPG/PNG/WebP do 1 MB, sprema se kao WebP do 1600 × 1200 (`promotion_banner_image`).
  Čeka (`pending`) odobrenje u `/administracija/sponzorisano` („Plaćena mjesta” pod Članarine i
  brojke). Dok čeka, drži svoje mjesto u kapacitetu. Odobren: plaćeni dani počinju u trenutku
  odobrenja (okidač dopušta pomak `starts_at`/`ends_at` samo pri `pending → active` reda plaćenog
  kreditima). Odbijen: `cancelled`, slika se briše, krediti se vraćaju.
- Povrat: okidač `promotion_credit_return` u bazi upisuje `spend_reversal`
  (`reversal:promotion:<id>`) kad god se red plaćen kreditima otkaže dok još čeka — odbijanje
  administracije, ili automatsko otkazivanje iz 0054 (djelatnost skinuta, promijenjen vlasnik,
  nalog suspendovan). Jednom: ključ je jedinstven, a otkazan red se ne može ponovo otvoriti.
- Mjesto koje je već stajalo (`active`) i otkaže ga automatsko pravilo 0054 ne vraća kredite samo
  od sebe. Administracija može vratiti kredite ručno redom `admin` u `credit_ledger`.
- Istek: red prestaje da se prikazuje u `ends_at` (`activePromotionSql` broji samo `active` u
  svom vremenu); status se ne mijenja u `completed`, kao ni ranije.
- Test mode: mjesto kupljeno test kreditima prikazuje se samo dok server radi u test modu
  (`AHIBIZZ_BILLING=test`); u live modu se ne vidi.
- Kupuje se samo na webu: `/naplata/sponzorisano`, `/api/checkout/sponsored` i `/oglasavanje` ne
  postoje u izdanju za Google Play (`next.config.ts`).
- Aplikacija (oba izdanja, od 20. 12. 2026.): `GET /api/credits` (stanje i historija, bez paketa i
  narudžbe), `GET /api/credits/sponsored` (cijene u kreditima, mjesta jedne djelatnosti, puni
  gradovi i „Moje promocije”) i `POST /api/credits/sponsored` (isti `createSwitchOnHandler` kao
  web). Postoje gdje postoje krediti (`creditsMode()`, i u Play izdanju), jer se tamo krediti
  troše, a ne kupuju; `server/promotions/sponsored-http.ts`.
- Brisanje naloga: slike banera se brišu (0054), redovi narudžbi i knjiženja kredita ostaju.

## Gdje se vidi

- Pretraga: „Prvi u pretrazi” ide prvi u svakoj javnoj listi osim „Novi na AhiBizzu”; „Prvi u
  kategoriji” ispred njega kad je izabrana kategorija; „Prvi u blizini” ispred svih kad je izabran
  grad ili blizina.
- Početna: „U blizini” (telefon i web) i baner u mjestu „Sponzorisano” za grad koji „U blizini”
  koristi (izabrani grad, inače grad s profila). Plaćeni baner ide ispred baneru administracije.
- Mapa: marker djelatnosti s „Prvi u blizini” je u akcentu, s mekim prstenom.

## Stranice

- `/naplata/sponzorisano`: izbor djelatnosti, stanje kredita, četiri mjesta, uključivanje.
  Veze: „Moj paket” (red ispod „Ahi krediti”), „Ahi krediti” (dugme „Uključi Sponzorisano”) i
  pregled naloga (red „Sponzorisano” umjesto „Uskoro”).
- `/oglasavanje`: javna stranica, i bez prijave i dok je aplikacija zatvorena; postoji dok server
  ima proizvode kredita. Veza u podnožju stranica pored naslovne.
- `/administracija/sponzorisano`: baneri koji čekaju odobrenje, pa sva mjesta koja sada stoje, s
  vlasnikom, dometom i krajem; odatle ide poruka vlasniku.

## Nije izgrađeno

- Rezultati (prikazano, otvoreno, poruke i pozivi): prikazi u listama se ne broje.
- Fotografija u zaglavlju stranice `/oglasavanje` sa crteža.
- Upozorenje administraciji o banerima koji čekaju (vidi se samo na njihovoj stranici).
