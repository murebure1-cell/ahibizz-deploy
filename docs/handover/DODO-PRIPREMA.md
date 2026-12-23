# Dodo: priprema samo za web (naplata nije uključena)

> Najnovije stanje je na dnu: „Stanje 5. 12. 2026.“

Stanje: 23. 11. 2026. Ovo je spisak za odluku, ne implementacija. Na ovoj grani nema Dodo koda, ključeva, checkout rute ni promjene cijena. Play izdanje ostaje bez kupovine, cijena i linkova na web checkout.

## Model koji Ajdin opisuje (ne mijenjati bez potvrde)

- **Pretplate** Basic, Startup i Business (AI Pro): mjesečno ili godišnje, plaćaju se novcem.
- **Krediti** se kupuju zasebno i troše na banere i isticanje.

## Šta je sada u kodu

- Isticanje se plaća bankovnom uplatom na webu (promotions-v2). Play build zatvara `/istakni`, `/paketi`, `/oglasavanje`, `/naplata`, `/podrzi`, `/nalog/isticanja` i `/api/checkout`, `/api/paketi` (CI to provjerava).
- Raniji Dodo **test** (sandbox, EUR 5,11, sedmodnevni testni zapis) je radio, ali je kod uklonjen (`docs/handover/OBRISANO.md`). Ostale su samo već primijenjene migracije (`0022_dodo_test_checkout.sql`); ne mijenjati ih.
- U testu **povrat novca nije prošao** (Dodo je vratio 409, povrat nije potvrđen).
- Važeće cijene od 14. 12. 2026. (`docs/PROIZVOD.md`, migracija 0100): Basic besplatno prvih 12 mjeseci, zatim 50 KM, Startup 80 KM i Business 120 KM mjesečno; Enterprise je ponuda po dogovoru, bez naplate. Sve ranije cijene (29,90 / 49,90 / 89,90 KM od 30. 11., Business 99,90 KM od 9. 12., 19,90 / 39,90 / 79,90 KM od 25. 11., 29/49/89 BAM mjesečno i 290/490/890 BAM godišnje) više ne važe.

## Šta Ajdin mora potvrditi prije bilo kakve naplate

1. **Obuhvat Dodo odobrenja**: koje ponude Dodo dozvoljava (pretplate, jednokratni krediti, oboje), za koje zemlje i u kojoj valuti naplaćuje (BAM ili EUR/USD). Pisani dokaz iz Dodo naloga.
2. **Javne cijene i intervali**: mjesečni iznosi su odlučeni 14. 12. 2026. (`docs/PROIZVOD.md`). Ostaje: postoji li godišnja cijena, da li važi 12-mjesečna obaveza kod mjesečnog plaćanja, te cijene i količine paketa kredita.
3. **Uslovi**: uslovi korištenja i pretplate, ko je prodavač (Dodo kao merchant of record ili AhiBizz), porez i PDV.
4. **Povrat i otkazivanje**: kada i kako korisnik otkazuje, šta se dešava s ostatkom perioda i neiskorištenim kreditima, rok povrata. Povrat mora proći test prije uključivanja.
5. **Wise isplata**, odvojeno: da li je Wise račun za isplate od Dodo-a otvoren, potvrđen i povezan. Status Wise isplate ne potvrđuje da je naplata spremna, niti obrnuto.
6. **20% razvojnog izdvajanja** (`AGENTS.md`): računa se od potvrđenih primitaka umanjenih za stvarne poreze, naknade i ispravke. Ne prikazivati ga kao uplatu Fondaciji.

## Tehnički redoslijed kad odluke budu potvrđene (zaseban PR)

1. Dodo **test mode**: proizvodi i pretplate tačno prema potvrđenim cijenama; ključevi samo kao serverske varijable, nikad `NEXT_PUBLIC_`.
2. Checkout samo na webu. Nove rute dodati na Play listu zatvorenih ruta i u CI provjeru.
3. Webhook s provjerom potpisa, trajni inbox i provjera iznosa, valute i proizvoda prije dodjele prava.
4. Testirati kupovinu, obnovu, otkazivanje, neuspjelu naplatu i **povrat** u test modu na izoliranoj bazi.
5. Tek nakon odobrenja: živi ključevi, koje Ajdin sam upisuje u OctaDeploy, i prva prava uplata uz njegov pristanak.

## Stanje 5. 12. 2026.: web članarine kroz Dodo su izgrađene, naplata je i dalje isključena

Gornji dio ovog dokumenta je stanje od 23. 11. i ostaje kao zapis. Od 5. 12. na grani `claude/dodo-memberships` postoji cijela izrada po `codex/ZADATAK-6-DODO.md` (dijelovi A–D). Ništa od toga nije pušteno, ništa nije isprobano na pravom Dodo nalogu i ništa ne radi dok se na serveru ne postavi `AHIBIZZ_BILLING`.

### Šta je izgrađeno

- **Prekidač**: `AHIBIZZ_BILLING` (prazno ili `off` = isključeno; `test`; `live`). Dok je isključeno, sve rute pod `/api/checkout` odgovaraju 404, stranice pod `/naplata` ne postoje, a početna, privatnost, pregled naloga i administracija su kao prije. U Play izdanju naplate nema bez obzira na prekidač.
- **Baza**: migracija `0079_dodo_memberships.sql` (narudžbe, pretplate, uplate, povrati, periodi, Dodo knjiženja, ulazno sanduče za webhook, red podsjetnika).
- **Server** (`src/server/billing/`): Dodo pozivi samo kroz `fetch`; potpisani webhook `POST /api/checkout/webhook` s trajnim sandučetom; uplata uključuje paket tek kad se slažu valuta, iznos i proizvod, inače čeka provjeru u administraciji; paket se vraća na Basic kad plaćeno vrijeme istekne ili kad se uplata u cijelosti vrati; ručna dodjela administratora se ne poništava.
- **Ekrani**: `/naplata/placanje` (Dodo okvir unutar naše stranice), `/naplata/povratak` („Plaćeno“ i čekanje), `/naplata` („Moj paket“: stanje, promjena paketa od sljedećeg plaćanja, otkazivanje, računi, nova kartica nakon neuspjele naplate), `/naplata/basic` (besplatna godina).
- **Basic**: besplatna godina od prve prijave uz otvorenu aplikaciju, samo dok je naplata uključena; podsjetnici emailom 30 i 7 dana prije kraja i na kraju. Ko ne plati, ništa ne gubi osim mogućnosti da doda novu djelatnost, sobu ili vozilo. Za pretprijavljene i dalje važi pravilo iz migracije 0078, nezavisno od naplate.
- **Administracija**: „Članarine“ (kolone „Plaćena do“ i „Zadnja uplata“) i „Krediti i uplate“ (`/api/admin/uplate`), gdje se uplata koja čeka provjeru označi kao riješena, uz bilješku (`/api/checkout/admin/resolve`).
- **Paket ne daje oznaku provjere ni Halal oznaku.** Povrat novca se radi samo u Dodo panelu.

### Zatvorena aplikacija

Dok je aplikacija zatvorena, `/naplata` se ponaša kao svaka druga stranica aplikacije: gost i prijavljeni član koji nije administracija budu preusmjereni na „Uskoro otvaramo“ (gosta preusmjeri proxy, člana kapija u layoutu i u samoj stranici), bez obzira na to da li je naplata uključena. Tek kad je aplikacija otvorena, ili za administraciju, stranica provjeri naplatu i, dok je isključena, odgovori „stranica ne postoji“ (404). Rute pod `/api/checkout` i dalje odgovaraju 404 dok je naplata isključena, bila aplikacija otvorena ili ne.

### Činjenice o Dodo nalogu (upisao vlasnik, 5. 12. 2026.)

Šest proizvoda postoji u Dodo nalogu. Napravljeni su 5. 12. 2026. kao mjesečne pretplate u EUR, s uključenim porezom (tax inclusive), kategorija SaaS. ID proizvoda nije tajna.

| Paket | Cijena | Test Mode | Live Mode |
|---|---|---|---|
| Basic | 25,56 € (50 KM; od 14. 12. 2026, do tada 15,29 €) | `pdt_0NtRROV7FFtq424mbe1iv` | `pdt_0NtRRtJXlJaTcqC5GsRRI` |
| Startup | 40,90 € (80 KM; od 14. 12. 2026, do tada 25,51 €) | `pdt_0NtRRYKRKjbkVltcL4nYj` | `pdt_0NtRS5hQ03470WxKiivom` |
| Business | 61,36 € (120 KM; od 14. 12. 2026, do tada 51,08 €) | `pdt_0NtRRhRU38n3D3ctK8Rfd` | `pdt_0NtRS9X3DJUzNR1SDT9HB` |

Idu u `DODO_TEST_PRODUCT_BASIC`, `DODO_TEST_PRODUCT_STARTUP`, `DODO_TEST_PRODUCT_BUSINESS`, odnosno `DODO_LIVE_PRODUCT_…`.

Postavke u Dodo panelu: promjene pretplate (subscription updates) **uključeno**; trenutno otkazivanje (immediate cancellation) **isključeno**; otkazivanje na sljedeći datum naplate (cancel at next billing date) **uključeno**; pauza **isključeno**; grace period **isključeno**; adaptive currency **isključeno**.

**Tajne** su API ključ i tajna webhooka (`DODO_TEST_API_KEY`, `DODO_TEST_WEBHOOK_SECRET`, `DODO_LIVE_…`). Njih vlasnik upisuje sam u okruženje servera. Ne pišu se ni u ovaj dokument, ni u repozitorij, ni u chat.

### Ako se ikad uvede Content-Security-Policy za stranice

Od 9. 12. 2026. stranice imaju CSP (`src/server/page-policy.ts`): skripte samo s nonceom ili otiskom, a `frame-src` nije ograničen, pa Dodov okvir radi. Ako se ikad ograniči `frame-src` ili `script-src`, stranici za plaćanje treba:

- `script-src 'self'`
- `frame-src https://checkout.dodopayments.com https://test.checkout.dodopayments.com`
- `connect-src 'self'`

Adresa okvira u Live Mode i eventualne druge adrese (3-D Secure) nisu dokumentovane; upisati šta se stvarno vidi u koraku 2 dolje.

### Probni popis u Test Mode (odjeljak 8.3 zadatka): nije rađen

Radi ga vlasnik s voditeljem, na probnom serveru s otvorenom aplikacijom i `AHIBIZZ_BILLING=test`. Kartice i postupak su u `codex/ZADATAK-6-DODO.md`, odjeljak 8.3. Rezultat upisati ovdje. Live Mode ne počinje dok korak 10 (povrat) ne prođe.

| # | Šta se provjerava | Datum | Rezultat | Napomena |
|---|---|---|---|---|
| 1 | `GET /products/{id}` za tri proizvoda odgovara cjenovniku (U4) | | | |
| 2 | Kupovina Startup karticom 4242…: okvir unutar stranice, EUR 25,51, „Paket Startup je aktivan“, sanduče, „Visa •••• 4242“, Dodo email s računom (U1, U5, U6, U7, U12) | | | |
| 3 | 3-D Secure kartica: provjera se završi unutar okvira (U13) | | | |
| 4 | Odbijena kartica: „Plaćanje nije prošlo“, novi okvir „Pokušaj ponovo · 25,51 €“, zatim dobra kartica | | | |
| 5 | Ponovljen webhook = duplikat; pogrešan potpis = 401 | | | |
| 6 | Obnova; neuspjela obnova → Basic i „Nije plaćeno“; nova kartica → opet Startup (U10) | | | |
| 7 | „Otkaži članarinu“: „Otkazano“ i datum; koji događaji stignu (U8) | | | |
| 8 | „Promijeni paket“ gore i dolje: jedna naplata punog iznosa na datum promjene; „Odustani“ (U3, U9, U8) | | | |
| 9 | „Računi“: redovi, PDF, tuđi račun = 404 | | | |
| 10 | **Povrat novca** iz Dodo panela: `refund.succeeded`, paket skinut | | | |
| 11 | Dodo knjiženja jedne uplate naspram panela: pravilo za naknade (U11) | | | |
| 12 | Basic: 20 dana do kraja → kupovina s 0,00 danas; istekla godina → „Nije plaćeno“, tri emaila | | | |
| 13 | Instalirana PWA na telefonu: koraci 2 i 4 | | | |
| 14 | Play build: `/naplata` i `/api/checkout/webhook` daju 404, nigdje EUR ni „Odaberi“ | | | |
| 15 | `AHIBIZZ_BILLING=off`: sve kao prije izrade | | | |

### Otvorene odluke vlasnika (izgrađeno po zadanim vrijednostima iz zadatka)

D2 (od kada teče besplatna godina), D3 (plaćanje Basica prije kraja besplatne godine), D4 (povrat samo u Dodo panelu), D6 (Dodo kao prodavač u tekstu privatnosti), D7 (hrvatski jezik u okviru), D8 (nema poništavanja zakazanog otkazivanja), D9 (nema grace perioda), D10 (tekstovi stanja bez crteža).

### Proba na Dodo Test Mode, 6. 12. 2026.

Kod s grane je isproban lokalno na pravom Dodo testnom API-ju. Šta je potvrđeno, a šta nije:

**Potvrđeno**: polja proizvoda (`is_recurring`, `price.type: recurring_price`, valuta, cijena u centima, `payment_frequency_interval: Month`, broj 1, `tax_inclusive`); kreiranje checkout sesije i `cks_` sesija na `test.checkout.dodopayments.com`; okvir unutar naše stranice (polja kartice su u ugniježdenom okviru `sdk-v2.custom.hs.dodopayments.com`); tri `ahibizz_*` ključa stižu na prvoj uplati, `product_cart` je `null`; odbijene kartice (`CARD_DECLINED`, `INSUFFICIENT_FUNDS`) → narudžba neuspjela, ekran greške, ponovni pokušaj; lista računa i PDF; kupovina Basica s besplatnim danima (`trial_period_days` prihvaćen, okvir javlja `total: 1529, finalTotal: 0`, uplata `total_amount: 0`); isključena naplata i Play izdanje → 404. Za Mastercard testnu karticu Dodo vraća zadnje četiri cifre bez vrste kartice, pa se tada prikazuje „Kartica •••• 4444“.

**Nije pokriveno probom** i ostaje za popis iznad: stvarna isporuka webhooka s Dodo strane, oblik objekta pretplate (čitanje je odbijeno zbog dozvola ključa), 3-D Secure, povrat novca, obnova, instalirana PWA, produkcijski build iza ingress guarda.

### Dozvole (scopes) API ključa

Stari testni ključ je imao: `payments:read`, `refunds:write`, `products:read`, `checkout_sessions:write`, `webhooks:write`. Dodo je čitanje pretplate odbio s 403, pa ključ mora imati i dozvole za pretplate. **Najjednostavnije: napraviti ključ s punim pristupom (full access)**, i za Test i za Live Mode.

Ako se dozvole biraju pojedinačno, ovo su svi pozivi koje aplikacija šalje (`src/server/billing/dodo.ts`):

| Poziv | Čemu služi | Dozvola |
|---|---|---|
| `POST /checkouts` | nova narudžba | `checkout_sessions:write` |
| `GET /checkouts/{id}` | provjera narudžbe | nije utvrđeno; u probi je radilo sa starim ključem |
| `GET /payments/{id}` | provjera uplate, iznos povrata | `payments:read` |
| `GET /invoices/payments/{id}` | PDF računa | nije utvrđeno; u probi je radilo sa starim ključem (vjerovatno `payments:read`) |
| `GET /products/{id}` | provjera cjenovnika | `products:read` |
| `GET /subscriptions/{id}` | stanje pretplate | `subscriptions:read` |
| `PATCH /subscriptions/{id}` | otkazivanje na kraju perioda | `subscriptions:write` |
| `POST /subscriptions/{id}/change-plan` | promjena paketa | `subscriptions:write` |
| `DELETE /subscriptions/{id}/change-plan/scheduled` | odustajanje od promjene | `subscriptions:write` |
| `POST /subscriptions/{id}/update-payment-method` | nova kartica | `subscriptions:write` |
| `GET /balances/ledger` | naknade po uplati | `balances:read` |

Aplikacija ne šalje nijedan poziv za kupce (`customers:read` nije potreban), za povrate (povrat se radi u Dodo panelu, pa `refunds:write` aplikaciji ne treba) ni za webhooke (`webhooks:write` ne treba; adresa webhooka se upisuje u panelu). Dozvole za pretplate i stanje računa nisu isprobane, jer ih probni ključ nije imao.

### Druga proba na Dodo Test Mode (ključ s punim pristupom), 6. 12. 2026.

**Potvrđeno na pravom Dodo testnom API-ju**: kupovina sama stigne do „Plaćeno“ (redovi upisani oko 11 sekundi nakon klika, bez webhooka); otkazivanje; promjena paketa i odustajanje od nje; Basic s besplatnim danima; naknade; odbijena kartica i ponovni pokušaj; dva taba odjednom; stanje „potvrda kasni“; tekstovi u administraciji; hrvatski jezik u okviru. Popis polja objekta pretplate je potvrđen (aplikacija ga čita ispravno). Naknade stižu kao Dodo knjiženja `payment` (credit) i `payment_fees` (debit), u centima.

**Nova kartica nakon neuspjele naplate**: Dodo vraća kratki link na `test.checkout.dodopayments.com/…` koji se sam otvara na engleskom. Aplikacija mu dodaje `forceLanguage=hr` (odnosno jezik korisnika), i tada je na hrvatskom. Temu i dugme za novčanike (wallet) na toj stranici nije moguće postaviti kroz API; izgled je onaj iz Dodo panela.

**Obnova bez webhooka**: ako događaj o obnovi ne stigne, sweep pola sata nakon isteka plaćenog vremena pročita pretplatu i listu njenih uplata s Dodo-a (`GET /payments?subscription_id=…`) i upiše uplatu koja nedostaje, s periodom i računom. Uplata obnove ima `charge_type: "renewal"`, `checkout_session_id: null`, tri `ahibizz_*` ključa i `subscription_id`.

**Korak 6 popisa se ne može uraditi kako je napisan**: Dodo-ova objavljena testna kartica za neuspjelu obnovu `4000000000000341` bude odbijena već pri kupovini, pa se s njom pretplata ne može ni napraviti. Uspješna obnova se u Test Mode može izazvati tako da se `next_billing_date` pretplate pomjeri nekoliko minuta unaprijed (`PATCH /subscriptions/{id}`). Za neuspjelu obnovu treba naći drugi način ili pitati Dodo podršku.

**I dalje nedokazano**:

- stvarna isporuka webhooka i provjera njegovog potpisa;
- neuspjela obnova i stanje `on_hold`;
- šta se stvarno naplati kad zakazana promjena paketa stupi na snagu (pregled, `change-plan/preview`, odgovara `immediate_charge.summary.total_amount: 4597` iako se pri zakazivanju ništa ne naplati);
- 3-D Secure;
- povrat novca;
- osporena uplata (dispute);
- instalirana PWA;
- produkcijski build iza ingress guarda.

## Ahi krediti kroz Dodo (odluka vlasnika 7. 12. 2026.)

Na grani `claude/ahi-credits` je izgrađena kupovina Ahi kredita karticom kroz Dodo, kao jednokratna uplata (ne pretplata). Ništa od toga nije pušteno ni isprobano na pravom Dodo nalogu.

### Šta je izgrađeno

- **Paketi** (`src/lib/credits.ts`, ista tri reda u migraciji `0084_ahi_credits.sql`):

| Paket | Krediti | Cijena | Naplata (jednokratno) |
|---|---|---|---|
| small | 200 | 20 KM | 10,23 € |
| medium | 550 | 50 KM | 25,56 € |
| large | 1150 | 100 KM | 51,13 € |

- **1 KM = 10 kredita**; dva veća paketa nose više. Krediti ne ističu, ne mogu se prenijeti drugom nalogu ni isplatiti, i troše se kasnije na „Sponzorisano“. Krediti ne daju oznaku provjere ni Halal oznaku.
- **Baza**: migracija `0084_ahi_credits.sql`: `credit_order` (narudžba jednog paketa) i `credit_ledger` (svaka promjena stanja; red se nikad ne mijenja ni briše). Stanje je zbir knjiženja u trenutnom načinu, pa test kupovina nikad ne daje kredite u Live Mode.
- **Server**: narudžba i Dodo checkout (`src/server/billing/credits.ts`), uplata i povrat (`src/server/billing/credit-payments.ts`), isti potpisani webhook kao za članarine. Krediti se upisuju samo kad se slažu EUR, iznos paketa, proizvod paketa i kad uplata nije pretplata; inače narudžba čeka provjeru u administraciji. Povrat (samo u Dodo panelu) oduzima srazmjeran dio kredita, zaokružen naviše, najviše koliko je paket dao; stanje tada može pasti ispod nule. Osporena uplata čeka provjeru.
- **Ekrani**: `/naplata/krediti` (stanje, paketi, historija) i `/naplata/krediti/povratak`; rute `/api/checkout/credits` i `/api/checkout/credits/orders/{id}`.

### Varijable na serveru

Šest novih varijabli, po tri za svaki način; čita se samo onaj način koji je u `AHIBIZZ_BILLING`:

- `DODO_TEST_PRODUCT_CREDITS_SMALL`, `DODO_TEST_PRODUCT_CREDITS_MEDIUM`, `DODO_TEST_PRODUCT_CREDITS_LARGE`
- `DODO_LIVE_PRODUCT_CREDITS_SMALL`, `DODO_LIVE_PRODUCT_CREDITS_MEDIUM`, `DODO_LIVE_PRODUCT_CREDITS_LARGE`

Krediti se nude **samo kad su postavljena sva tri** proizvoda za taj način, svaki drugačiji i nijedan isti kao proizvod paketa članarine. Ako nedostaje ijedan, krediti se ne nude (rute odgovaraju 404), a članarine rade kao prije.

### Kako napraviti tri proizvoda u Dodo panelu

Za svaki paket, posebno u Test Mode i u Live Mode:

1. Novi proizvod, vrsta **jednokratna uplata (one-time)**, ne pretplata.
2. Valuta **EUR**, cijena **tačno** 10,23 €, 25,56 € odnosno 51,13 €, porez **uključen u cijenu (tax inclusive)**.
3. ID proizvoda (`pdt_…`) upisati u odgovarajuću varijablu iznad. ID nije tajna.

Aplikacija pri svakoj narudžbi provjeri proizvod (jednokratan, EUR, tačan iznos, porez uključen); ako se ne slaže, narudžba se ne otvara i kupac vidi da naplata trenutno nije dostupna.

### Provjera u Test Mode prije Live Mode

1. Sa `AHIBIZZ_BILLING=test` i tri testna proizvoda: na `/naplata/krediti` se vide tri paketa i stanje 0.
2. Kupiti mali paket testnom karticom: povratna stranica javlja da je plaćeno, stanje je 200, u historiji jedno knjiženje.
3. Osvježiti povratnu stranicu i sačekati webhook: stanje ostaje 200, knjiženje se ne ponavlja.
4. Odbijena testna kartica: nema kredita, nova kupovina je moguća.
5. U Dodo panelu vratiti pola uplate, pa ostatak: stanje 100, pa 0; narudžba „vraćena“.
6. Prebaciti na `AHIBIZZ_BILLING=live` (bez kupovine): testni krediti se ne vide.
7. Tek tada upisati tri Live proizvoda; prvu pravu kupovinu radi vlasnik.

## Sponzorisano (7. 12. 2026.)

Krediti se troše na četiri mjesta „Sponzorisano” (migracija 0085). Pravila, cijene i povrat su u
`docs/handover/SPONZORISANO.md`.
