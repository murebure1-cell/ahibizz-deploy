# Google Play: koraci za prvu objavu Play aplikacije

Stanje 19. 12. 2026. Ovo je spisak za vlasnika. Odnosi se na pravu aplikaciju (Expo, repo
`ahibizz-native`, paket `com.ahibizz.app`), a ne na stari put kroz web omotač iz
`GOOGLE-PLAY.md`.

**Stanje u Play Consoleu, pročitano 19. 12. 2026:** nalog razvijača „ahibizz” postoji i lični je
(„Osobni račun”). Aplikacija AhiBizz, paket `com.ahibizz.app`, napravljena je i stoji kao skica
(zadnja izmjena 24. 11. 2026). Postavljanje aplikacije nije dovršeno, nijedan build nije poslan,
testera je 0. Console traži zatvoreni test s najmanje 12 testera kroz 14 dana prije zahtjeva za
produkciju. Interni test je dostupan odmah.

Pravila koja važe cijelim putem:

- Nalog, plaćanje, potpis i ključeve radi vlasnik. Niko drugi ne upisuje lozinke ni podatke kartice.
- Na telefon ili u trgovinu ide tek na vlasnikovo „Pusti”, i tek build koji je pokrenut na emulatoru.
- Googleova pravila se mijenjaju. Stavke označene s „provjeri u Consoleu” treba potvrditi na
  licu mjesta, jer ovdje stoje po sjećanju, a ne po današnjoj Googleovoj stranici.

## Šta je već pripremljeno

| Stavka | Gdje |
| --- | --- |
| Naziv, kratki i puni opis na 5 jezika | `docs/handover/PLAY-STORE-TEKSTOVI.md` (ar i tr čekaju pregled izvornog govornika) |
| Naslovna grafika 1024×500 | `play-store/naslovna-grafika-1024x500.png` u glavnom folderu projekta; ekrane u telefonima zamijeniti pravim snimcima prije objave |
| Ikona aplikacije | Vlasnik je 19. 12. izabrao varijantu B („grafitno staklo”): `play-store/ikona-512x512.png` za trgovinu, `play-store/ikona.svg` kao izvor. U aplikaciji još stoji stara; za Android treba je izvesti kao adaptivnu ikonu (znak na 2/3 platna kao prednji sloj, podloga kao zaseban sloj) i probati na emulatoru |
| Politika privatnosti | `https://ahibizz.com/privatnost` (javna, bez prijave) |
| Brisanje naloga | `https://ahibizz.com/brisanje-naloga` (javna, bez prijave) |
| Play izdanje bez plaćanja | `eas.json`, profil `production`, postavlja `AHIBIZZ_PLAY=1` |

## Šta još fali prije objave

1. **Snimci ekrana telefona**, najmanje 2, preporučeno 6–8, iz prave aplikacije. Prave se kad
   faze gradnje budu gotove.
2. **Nova ikona u samoj aplikaciji** (adaptivni slojevi), vidi tabelu gore.
3. **Odluke vlasnika (19. 12.):** zahtjev za brisanje naloga obrađuje se najkasnije u roku od
   30 dana, kako već piše na `/brisanje-naloga` i `/privatnost`; e-mail za kontakt u trgovini je
   `podrska@ahibizz.com`. Adresa postoji u cPanelu kao prosljeđivanje na vlasnikov Gmail i
   isprobana je 19. 12. (server primio, Gmail prihvatio).
4. **Dvanaest testera** za zatvoreni test: e-mail adrese Google naloga ljudi koji će aplikaciju
   držati instaliranu 14 dana.
5. **Probni nalog za Googleov pregled:** vlasnik je 19. 12. odobrio da se napravi na živoj
   aplikaciji. Odobren, s potvrđenim e-mailom, bez pristupa administraciji. Lozinku bira i
   upisuje vlasnik, i to samo pri registraciji i u Play Console.
   Adresa naloga je `pregled@ahibizz.com` (prosljeđivanje na vlasnikov Gmail, napravljeno
   19. 12.); vlasnik se njome registruje, potvrdi e-mail i odobri nalog u administraciji.

## Koraci u Play Consoleu, redom

1. **Nalog razvijača:** urađeno, lični nalog „ahibizz”.
2. **Nova aplikacija:** urađeno, AhiBizz stoji kao skica.
3. **Play App Signing** ostaje uključen (Google čuva ključ za potpis). Ključ za slanje pravi EAS
   pri prvom produkcijskom buildu i čuva ga na Expo nalogu `tabex075`.
4. **Stranica u trgovini:** tekstovi iz `PLAY-STORE-TEKSTOVI.md`, ikona, naslovna grafika, snimci
   ekrana, kategorija (prijedlog: „Posao”), kontakt e-mail, adresa politike privatnosti.
5. **Sadržaj aplikacije** (obrasci u Consoleu):
   - *Pristup aplikaciji:* potrebna je prijava i nalog odobrava administracija, zato dati probni nalog.
   - *Oglasi:* aplikacija prikazuje istaknute djelatnosti; odgovoriti prema stvarnom Play buildu.
   - *Ocjena sadržaja:* ima korisničkog sadržaja (profili, slike, reels, recenzije, poruke) uz
     prijavu, blokiranje i moderaciju. Ne birati „nema korisničkog sadržaja”.
   - *Ciljna publika:* odrasli (registracija traži 18 godina).
   - *Sigurnost podataka:* vidi dio ispod.
   - *Brisanje naloga:* upisati adresu `/brisanje-naloga`.
6. **Interni test:** prvi build ide ovdje. Instalirati na pravi telefon iz Playa i proći tok od
   prvog pokretanja do prijave.
7. **Zatvoreni test:** obavezan za ovaj nalog. Treba najmanje 12 testera koji ostanu uključeni
   14 dana zaredom; tek tada Console otvara zahtjev za produkciju. Spisak 12 e-mail adresa
   (Google nalozi) priprema vlasnik.
8. **Nakon odobrenja:** objava tek na vlasnikovo „Pusti”. Zabilježiti verziju, build i commit.

## Sigurnost podataka: prema onome što aplikacija danas radi

Radni popis, nije poslata izjava. Izveden je iz `ahibizz-native/app.json` i servera.

| Podatak | Prikuplja se | Napomena |
| --- | --- | --- |
| Ime, e-mail, identifikator naloga | da | potrebno za nalog |
| Obraćanje (brat/sestra) | da | izbor naloga `addressAs`; služi samo za tekst |
| Telefon, adresa, opis profila i djelatnosti | da, po izboru | dio je javnog profila prema postavkama vidljivosti |
| Lokacija | da, po izboru | samo dok je aplikacija otvorena; bez praćenja u pozadini |
| Fotografije i video | da, po izboru | samo ono što korisnik sam izabere iz galerije |
| Poruke, termini, recenzije | da | vide ih učesnici i djelatnost |
| Podaci za obavijesti (uređaj) | da, po izboru | Firebase Cloud Messaging |
| Podaci o plaćanju | ne | Play izdanje ne naplaćuje ništa |
| Oglasni ID | ne | |

Primaoci izvan AhiBizza: hosting i baza, slanje e-maila, Firebase za obavijesti, Google Maps za karte.

Dozvole u buildu danas: lokacija dok je aplikacija otvorena, obavijesti, izbor slika. Kamera i
mikrofon su isključeni.

**Pažnja:** nacrtani ekran „Kasa: skeniraj” čita QR kod kamerom. Kad se izgradi, aplikacija će
tražiti dozvolu za kameru, pa se ovaj popis i izjava u Consoleu moraju dopuniti prije tog izdanja.
Isto važi ako prvi ulazak (ekran „Dozvole”) počne tražiti lokaciju za „u blizini”: tekst dozvole
u `app.json` danas kaže da se lokacija čita samo za mjesto djelatnosti.

## Šta nije provjereno

- Broj testera i dani su pročitani iz Consolea 19. 12. Ciljna verzija Androida koju Google
  traži nije provjerena.
- Stranice `/privatnost` i `/brisanje-naloga` nisu ponovo otvorene bez prijave tog dana.
- Tekst politike privatnosti ne spominje još izbor brat/sestra.
