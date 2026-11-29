# Privatnost, brisanje i Data safety

Stanje: 23. 11. 2026, grana `claude/play-internal-test`. Stranice `/privatnost` i `/brisanje-naloga` opisuju ono što kod stvarno radi. Ništa ovdje nije pravni savjet niti poslana Play deklaracija.

## Šta kod radi (dokazi)

| Podatak | Obavezno? | Gdje u kodu | Ko vidi / kome ide | Rok |
| --- | --- | --- | --- | --- |
| Ime, email, lozinka (hash) | Obavezno za nalog | Better Auth, `auth_user`, `auth_account` | Korisnik; ime prema vidljivosti | Do brisanja naloga |
| IP adresa i user agent sesije | Obavezno za prijavu | `auth_session` (`ipAddress`, `userAgent`) | Sigurnost prijave | Do odjave/isteka sesije; brisanje redova nakon isteka nije provjereno |
| Datum rođenja | Opcionalno, privatno | `personal_profile.birth_date`, editor ga označava „ne prikazuje se na profilu“ | Samo vlasnik | Do brisanja naloga |
| Profil: grad, država, opis, vještine, status, fotografije | Opcionalno | `personal_profile`, `personal_profile_image` | Prema vidljivosti profila | Do brisanja |
| Djelatnost: opis, kontakt, adresa, koordinate, radno vrijeme, fotografije | Opcionalno | `directory_business*` | Javno nakon objave | Do brisanja djelatnosti (sada briše i sadržaj, migracija 0056) |
| Reels: video i naslovnica | Opcionalno | `business_reel`, `business_reel_part` | Javno nakon odobrenja | Najviše 24 h od objave, zatim server briše bajtove (0055 + `expiry-worker`) |
| Poruke, prijave sadržaja, podrška | Opcionalno | `message_message`, `support_request` | Učesnici / moderatori | Do brisanja; kod brisanja naloga tekst poruke → „[Poruka obrisana]“ |
| Termini i podaci gostiju (ime, email, telefon) | Opcionalno | `booking_entry`, `rental_booking`, `stay_booking` | Gost i djelatnost | Prošli termini ostaju; kod brisanja naloga gosta ime/kontakt se uklanjaju |
| Lokacija uređaja | Opcionalno (dozvola) | `device-location.ts`, `home-nearby.ts` | Server prima koordinate zaokružene na 0,001° (~100 m) u upitu; ne upisuju se u bazu | Uređaj: ~1 km područje, najviše 24 h; serverski/hosting logovi: rok nepoznat |
| Adresa / tačka lokacije djelatnosti | Opcionalno | `geocoding.ts`, `LocationPicker.tsx` | Preglednik šalje direktno Photonu (photon.komoot.io); kod „moja lokacija“ i GPS koordinate | Kod pružaoca: nepoznato |
| Karte | Opcionalno | Google Maps (ako je `GOOGLE_MAPS_API_KEY`); bez ključa se karta ne prikazuje | Preglednik učitava pločice direktno (IP, područje) | Kod pružaoca |
| Pogodnosti za sestre: prekidač i izbor „Ko ti može pisati“ (migracija 0066; ekrani u izradi) | Opcionalno, isključeno dok ga osoba ne uključi | `auth_account_preferences.sisters_benefits`, `message_policy` | Samo vlasnik naloga. Prekidač se nikome ne prikazuje, ali je posredan podatak o spolu. Ko pokuša pisati, iz odgovora sazna da ona prima poruke samo od dopuštenih ili da ih ne prima | Do brisanja naloga; u izvozu podataka (dio „Profil i postavke“) |
| Dopuštene osobe i zahtjevi za poruke (0066) | Opcionalno | `message_permission` (ko, kome, stanje, datum; bez teksta) | Vlasnica liste vidi ime osobe; osoba koja pita vidi samo da je zahtjev poslan. Zahtjev ne pravi poruku, push ni aktivnost | Do odbijanja ili uklanjanja; kod brisanja naloga brišu se redovi na obje strane. Izvoz sadrži listu dopuštenih (`allowedToWrite`) i zahtjeve koje je osoba sama poslala a još čekaju (`requestsToWrite`), oboje ime i datum; tuđi zahtjevi upućeni njoj nisu u izvozu. Ime pošiljaoca na listi „Zahtjevi“ je ime njegovog naloga (do 60 znakova, bez kontrolnih znakova), koje on sam mijenja |
| Oznaka „Vodi sestra“ (0066) | Opcionalno, izjava vlasnice | `directory_business.sister_led` | Javno, na kartici i stranici djelatnosti; posredno govori o spolu vlasnice | Dok je vlasnica ne isključi, administracija ne ukloni (može i na arhiviranoj djelatnosti), djelatnost ne promijeni vlasnika ili se djelatnost ne ukloni: uklanjanje gasi oznaku. U izvozu vlasnice (`sisterLed` uz djelatnost) |
| Osoblje djelatnosti: ime, zanimanje, oznaka „Žena“ (0066) | Opcionalno; upisuje vlasnik djelatnosti o trećoj osobi, uz njen pristanak | `booking_staff` | Javno, i gostima bez prijave, na stranici djelatnosti | Do uklanjanja s liste (red se briše odmah, ne ostaje neaktivan) ili brisanja djelatnosti (`erase_business_content`); brisanje naloga vlasnika briše osoblje uklonjenih djelatnosti. U izvozu vlasnika (`staff` uz djelatnost) |
| Odabrana osoba i „Samo žensko osoblje“ na terminu (0066) | Opcionalno | `booking_entry.staff_id`, `staff_name`, `staff_woman`, `women_only` | Gost i djelatnost. `women_only` je posredan podatak o spolu gosta | Kopija imena ostaje na terminu i nakon uklanjanja osobe s liste i nakon brisanja djelatnosti; kod brisanja naloga gosta `women_only` se gasi. U izvozu gosta su `staff` (ime odabrane osobe) i `womenOnly` |
| Prijava investitora (AHI Investment, prva faza; migracija 0067): ime i prezime, email, telefon, grad, okvirni iznos (jedan od četiri raspona), modeli koji ga zanimaju, vrijeme saglasnosti za kontakt; uz to stanje prijave i bilješka administracije | Opcionalno; šalje je ko želi, s nalogom ili bez, uz označenu saglasnost da ga administracija kontaktira povodom prijave | `investor_application`; obrazac na `/investment`, prijem u `src/server/investment-http.ts` i `src/server/investment/applications.ts` | Samo administracija (`/administracija/investitori`), da pregleda prijavu i javi se osobi. Ne prikazuje se nikome drugom, nije dio profila i ne ide trećim stranama. Aplikacija povodom prijave ne šalje nijedan email; odgovor piše administracija iz svog programa za poštu. Lični podaci se ne pišu u logove; brojač pokušaja drži otisak (HMAC) adrese, ne adresu (isto važi za IP klijenta, kad ga ingress čuvar bude smio javljati; sada ne javlja). Pretraga administracije šalje email u tijelu zahtjeva, pa adresa ne ulazi u adresu stranice ni u zapise pristupa | Dok je administracija ne obriše. Briše se na zahtjev osobe, trajno (red nestaje, s bilješkom). Prijava nije vezana za nalog: brisanje naloga je ne briše i nije u izvozu podataka naloga. Rok za prijave koje nisu prihvaćene nije određen |
| Push pretplata | Opcionalno | `push_device`, `push_delivery` | Push servis preglednika (Android: obično FCM) | Do odjave/isključenja |
| Email | Obavezno za nalog | SMTP konfiguracija | Pružalac email usluge | Kod pružaoca |

## Odluke Ajdina (24. 11. 2026) — ugrađene

- **Upravljač podataka**: Ajdin Tabaković, Tuzla, Bosna i Hercegovina (fizičko lice), kontakt email podrške. Navedeno na `/privatnost`.
- **Najmanja dob**: 18 godina. Navedeno na `/privatnost`; registracija traži potvrdu „Imam najmanje 18 godina“ uz pravila i privatnost. Play Target audience: 18+.
- **Rok za zahtjeve i brisanje**: najkasnije 30 dana. Navedeno na `/privatnost` i `/brisanje-naloga`.
- **Hosting**: OctaDeploy (aplikacija i baza). Javni DNS ahibizz.com vodi Octagon Solution.
- **Play host**: `app.ahibizz.com` (vidi `GOOGLE-PLAY.md`).

## Još otvoreno

1. **SMTP pružalac**: javni SPF za ahibizz.com dozvoljava samo vlastiti server `mail.ahibizz.com` (65.21.171.158). Potvrditi naziv `SMTP_HOST` u OctaDeployu (bez lozinke) i ko vodi taj mail server; zatim ga navesti na `/privatnost` umjesto „pružalac email usluge“.
2. **Pravni okvir**: na koji zakon se pozivamo (BiH ZZLP, GDPR za korisnike iz EU) i kome se podnosi prigovor (nadzorni organ).
3. **Rokovi**: evidencija uplata (zakonski rok), serverski/hosting logovi i rezervne kopije (OctaDeploy panel prikazuje „Čuva se 30 dana“ za backup aplikacije).
4. **Prenos djelatnosti pri brisanju naloga**: ko odobrava prenos vlasništva i šta treba od nove osobe.
5. **Pogodnosti za sestre (0066)**: `/privatnost` još ne spominje prekidač, listu dopuštenih, javno osoblje s oznakom „Žena“ ni oznaku „Vodi sestra“. Dopuniti tekst prije puštanja; odlučiti da li se ime osoblja na starim terminima briše kad se osoba ukloni s liste ili djelatnost obriše (sada ostaje kao dio termina), i da li Data safety treba novu stavku za podatke o trećim osobama (osoblje).
6. **Prijava investitora (0067)**: `/privatnost` nabraja podatke koje aplikacija prikuplja, a prijavu investitora još ne spominje. Tekst nije mijenjan; prijedlog dopune je ispod i čeka Ajdina ili pravnika. Treba odlučiti i rok čuvanja prijava koje nisu prihvaćene, te da li Data safety treba dopunu (stranice nema u Play izdanju).
7. **Pregled teksta**: Ajdin ili pravnik čita `/privatnost` i `/brisanje-naloga` prije unosa URL-ova u Play Console.

## Prijava investitora: kako se briše i prijedlog teksta

**Kako administracija briše prijavu.** Osoba piše na email podrške ili kroz kontakt formu i navede email adresu s kojom je poslala prijavu. Administrator otvori `/administracija/investitori`, u polje „Nađi prijavu po emailu” upiše cijelu adresu i dobije sve prijave s te adrese, u svim stanjima (pretraga je po tačnoj adresi; mala i velika slova nisu bitna). Prijavu može naći i u listi po stanju, gdje svaki red pokazuje ime i email. Otvori je, pod „Obriši prijavu” označi „Potvrđujem trajno brisanje ove prijave.” i pritisne „Trajno obriši prijavu”. Red se briše iz baze zajedno s bilješkom i ne može se vratiti; ostaje u rezervnim kopijama dok one ne isteknu (30 dana). Ako je ista osoba poslala više prijava, briše se svaka. Brisanje naloga ne briše prijavu, jer prijava nije vezana za nalog: kod zahtjeva za brisanje naloga treba istom pretragom provjeriti i email naloga.

**Prijedlog dopune za `/privatnost` (nije unesen u tekst).** U dio „Opcionalni podaci” dodati stavku:

> **Prijava investitora (AHI Investment)**: ime i prezime, email, telefon, grad, okvirni iznos i modeli koji te zanimaju, koje upišeš u prijavu. Koristimo ih samo da pregledamo prijavu i da ti se javimo. Vidi ih samo administracija AhiBizza. Prijava nije ugovor i kroz AhiBizz se ne uplaćuje novac. Prijavu brišemo na tvoj zahtjev.

U dio „Koliko dugo čuvamo podatke” dodati: „Prijava investitora: dok ne zatražiš brisanje.” (ili rok koji vlasnik odredi). Rečenica „Aplikacija nema kupovina ni plaćanja.” ostaje tačna.

## Data safety radni popis (prema kodu)

- Prikuplja se: ime, email, korisnički ID (Personal info); fotografije i video (Photos and videos, opcionalno); poruke (Messages, opcionalno); precizna lokacija (Location, opcionalno, obrada za funkcionalnost); aktivnost u aplikaciji (favoriti, pretrage, sviđanja); identifikatori uređaja/sesije za sigurnost i push.
- Dijeljenje: prenos Photonu i kartama radi korisnik svjesno kod uređivanja lokacije/gledanja karte; provjeriti da li to Play smatra „dijeljenjem“ ili izuzetkom za obrađivača. Hosting, SMTP i push su obrađivači.
- Šifrovanje u prenosu: tvrditi samo nakon provjere HTTPS-a na finalnom Play hostu.
- Brisanje: korisnik može zatražiti brisanje u aplikaciji (Postavke → Brisanje naloga) i bez aplikacije na `/brisanje-naloga` ili emailom; djelatnost i Reel briše sam.
- Kupovine: Play izdanje nema kupovina; ne deklarisati podatke o plaćanju za Play.
