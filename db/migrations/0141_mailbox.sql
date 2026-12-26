-- "Pošta" of the administration (drawings approved by the owner on 2026-12-26). The letters stay
-- in the mailbox podrska@ahibizz.com; here are only the drafts and the prepared texts.
--
-- 1. admin_mail_draft: a letter being written, for the whole administration. `answers` names the
--    letter it answers ("i12", letter 12 of Inbox). `sending_at` is set while it goes out, so one
--    draft is sent once; a sent draft is deleted.
-- 2. admin_mail_template: prepared texts. "{{dan}}" is a field that must be filled before sending.
--
-- Safe on a live database with rows: both tables are new.

CREATE TABLE admin_mail_draft (
  id uuid PRIMARY KEY,
  author_id text NOT NULL REFERENCES auth_user(id),
  recipient text NOT NULL CHECK (char_length(recipient) <= 254),
  subject text NOT NULL CHECK (char_length(subject) <= 200),
  body text NOT NULL CHECK (char_length(body) <= 6000),
  answers text CHECK (answers ~ '^i[1-9][0-9]{0,9}$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sending_at timestamptz
);
CREATE INDEX admin_mail_draft_newest ON admin_mail_draft (updated_at DESC);
CREATE INDEX admin_mail_draft_author ON admin_mail_draft (author_id);

CREATE TABLE admin_mail_template (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (char_length(category) BETWEEN 1 AND 80),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 1 AND 200),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 6000),
  position integer NOT NULL,
  updated_by text REFERENCES auth_user(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_mail_template_author ON admin_mail_template (updated_by);

-- A letter half written to somebody goes away with her account.
CREATE FUNCTION forget_mail_drafts() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM admin_mail_draft WHERE lower(recipient)=lower(OLD.email);
  RETURN NEW;
END $$;
CREATE TRIGGER auth_user_forget_mail_drafts AFTER UPDATE OF erased_at ON auth_user
  FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
  EXECUTE FUNCTION forget_mail_drafts();

INSERT INTO admin_mail_template (category, name, subject, body, position) VALUES
('Podrška', 'Primili smo tvoje pitanje', 'Primili smo tvoje pitanje', 'Selam alejkum,

hvala ti na poruci. Primili smo tvoje pitanje i odgovor ti šaljemo do {{dan}}.

Ako u međuvremenu imaš još nešto da dodaš, samo odgovori na ovaj mail.', 1),
('Podrška', 'Prvi koraci', 'Kako početi na AhiBizzu', 'Selam alejkum,

evo kako da za nekoliko minuta predstaviš svoju djelatnost:

1. Napravi nalog na ahibizz.com sa svojim pravim imenom i prezimenom.
2. Otvori Profil, pa Moje djelatnosti, i dodaj djelatnost.
3. Upiši kategoriju, opis, lokaciju, radno vrijeme i dodaj fotografije.

Poslije toga djelatnost pregledamo i javimo ti čim bude objavljena.

Ako negdje zapne, napiši nam kod kojeg koraka.', 2),
('Podrška', 'Ne stiže email za potvrdu', 'Email za potvrdu naloga', 'Selam alejkum,

email za potvrdu ponekad završi u neželjenoj pošti. Pogledaj tamo i potraži poruku od AhiBizza.

Ako je nema, na stranici za prijavu upiši svoj email i lozinku, pa zatraži novu potvrdu.

Ako ni ona ne stigne, javi nam i tačnu email adresu sa svog naloga, da provjerimo s naše strane.', 3),
('Podrška', 'Pomoć pri prijavi', 'Pomoć pri prijavi na AhiBizz', 'Selam alejkum,

ako je tvoj nalog napravljen preko Googlea, prijavi se dugmetom „Nastavi s Googleom”, bez upisivanja lozinke.

Ako je nalog napravljen emailom, na stranici za prijavu izaberi „Zaboravljena lozinka?” i postavi novu.

Lozinku nam nikad ne šalji. Mi je ne tražimo.

Ako se i dalje ne možeš prijaviti, napiši nam šta piše na ekranu ili pošalji sliku.', 4),
('Podrška', 'Greška: treba nam još podataka', 'Treba nam još malo podataka', 'Selam alejkum,

hvala ti na prijavi greške. Da je brže nađemo, pošalji nam:

1. šta je trebalo da se desi i šta se umjesto toga desilo,
2. sliku ekrana,
3. koristiš li aplikaciju ili web, i na kojem telefonu ili računaru.

Čim je nađemo i ispravimo, javljamo ti se.', 5),
('Podrška', 'Greška je ispravljena', 'Greška iz tvoje prijave je ispravljena', 'Selam alejkum,

greška iz tvoje prijave je ispravljena: {{šta je ispravljeno}}.

Zatvori aplikaciju i otvori je ponovo da dobiješ novu verziju. Ako i dalje vidiš isto, odgovori na ovaj mail.

Hvala ti što pomažeš da AhiBizz bude bolji.', 6),
('Podrška', 'Brisanje naloga', 'Tvoj zahtjev za brisanje naloga', 'Selam alejkum,

primili smo tvoj zahtjev za brisanje naloga. Obradit ćemo ga najkasnije u roku od 30 dana i javiti ti kad bude gotovo.

Prije toga uradi dvije stvari:

1. Završi ili otkaži otvorene termine i rezervacije.
2. Izbriši svoje djelatnosti pod „Moje djelatnosti”. Ako neku treba preuzeti druga osoba, pošalji nam email njenog AhiBizz naloga.

Obrisan nalog ne možemo vratiti.

Ako ipak želiš zadržati nalog, odgovori na ovaj mail prije nego što nalog obrišemo.', 7),
('Članovi i pravila', 'Ispravi ime na profilu', 'Ispravi ime na svom AhiBizz profilu', 'Selam alejkum,

tvoj lični profil na AhiBizzu nosi ime „{{ime na profilu}}”. Lični profil mora nositi ime i prezime stvarne osobe, jer će svi članovi biti verifikovani.

Molimo te da u roku od 7 dana od ovog maila uradiš sljedeće:

1. Otvori Profil, pa Uredi profil, i upiši svoje ime i prezime.
2. Ako je to naziv tvoje djelatnosti, objavi je zasebno, pod „Moje djelatnosti”. Ti ćeš biti prikazan kao njen vlasnik.

Ako ime ne bude ispravljeno u tom roku, profil uklanjamo sa AhiBizza.

Ako misliš da je ovo greška ili ti treba pomoć, odgovori na ovaj mail.', 8),
('Članovi i pravila', 'Primili smo tvoju prijavu', 'Primili smo tvoju prijavu', 'Selam alejkum,

hvala ti na prijavi. Prihvatili smo je i već postupamo po njoj.

Prijavljenom ne otkrivamo ko ga je prijavio.

Ako primijetiš još nešto, slobodno nam javi.', 9),
('Članovi i pravila', 'Prijava je riješena', 'Riješili smo tvoju prijavu', 'Selam alejkum,

pregledali smo tvoju prijavu i preduzeli šta je trebalo.

Zbog privatnosti drugih članova ne pišemo pojedinosti o odluci.

Hvala ti što čuvaš zajednicu.', 10),
('Članovi i pravila', 'Profil je uklonjen', 'Tvoj AhiBizz profil je uklonjen', 'Selam alejkum,

tvoj profil je uklonjen sa AhiBizza.

Razlog: {{razlog}}

Upozorenje smo ti poslali {{datum upozorenja}}, a rok za ispravku je istekao.

Ako smatraš da odluka nije ispravna, odgovori na ovaj mail i napiši zašto. Odluku ćemo ponovo pregledati i odgovoriti ti.', 11),
('Članovi i pravila', 'Odgovor na prigovor', 'Odgovor na tvoj prigovor', 'Selam alejkum,

pregledali smo tvoj prigovor.

Odluka: {{odluka}}

Obrazloženje: {{obrazloženje}}

Ako imaš novi dokaz koji nismo vidjeli, pošalji ga kao odgovor na ovaj mail.', 12),
('Djelatnosti', 'Dopuni djelatnost prije objave', 'Tvojoj djelatnosti fali još malo do objave', 'Selam alejkum,

pregledali smo djelatnost „{{djelatnost}}”. Prije objave dopuni još ovo:

{{šta fali}}

Otvori Profil, pa Moje djelatnosti, izaberi djelatnost i uredi je. Kad sačuvaš izmjene, ponovo ih pregledamo.', 13),
('Djelatnosti', 'Djelatnost ne možemo objaviti', 'Djelatnost nije objavljena', 'Selam alejkum,

djelatnost „{{djelatnost}}” ne možemo objaviti na AhiBizzu.

Razlog: {{razlog}}

Na AhiBizzu objavljujemo isključivo djelatnosti koje posluju po islamskim propisima. Kad se razlog otkloni, djelatnost možeš ponovo poslati na pregled.', 14),
('Djelatnosti', 'Dokaz o porijeklu mesa', 'Potreban je dokaz o porijeklu mesa', 'Selam alejkum,

djelatnost „{{djelatnost}}” nudi meso, pa nam treba dokaz o njegovom porijeklu. Pošalji jedno od ovoga kao odgovor na ovaj mail:

1. važeći halal certifikat, ili
2. ime dobavljača i mesara koji kolje po islamskim propisima.

Porijeklo mesa upiši i na profilu djelatnosti, da ga vide i gosti.', 15),
('Djelatnosti', 'Kako do više pregleda', 'Kako da tvoju djelatnost vidi više ljudi', 'Selam alejkum,

djelatnost „{{djelatnost}}” će biti uočljivija ako dodaš:

1. logo i nekoliko pravih fotografija prostora ili posla,
2. tačnu lokaciju na mapi i radno vrijeme,
3. telefon i kratak opis onoga što nudiš.

Zamoli i zadovoljne kupce da ti ostave recenziju. Najviše pomažu one u kojima piše šta su tačno dobili.', 16),
('Članarine i saradnja', 'Kako platiti članarinu', 'Kako platiti AhiBizz članarinu', 'Selam alejkum,

članarinu biraš i plaćaš na web stranici ahibizz.com, u svom nalogu. U aplikaciji samo vidiš koju članarinu imaš.

Plaćaš karticom, a potvrda ti stiže na email.

Podatke o kartici nam nikad ne šalji mailom ni porukom.', 17),
('Članarine i saradnja', 'Provjeravamo tvoju uplatu', 'Provjeravamo tvoju uplatu', 'Selam alejkum,

primili smo tvoj upit o uplati i provjeravamo je.

Da je brže nađemo, pošalji nam datum uplate i email koji je korišten pri plaćanju. Broj kartice nam ne treba.

Javljamo ti se do {{dan}}.', 18),
('Članarine i saradnja', 'Upit za saradnju', 'Hvala na interesu za saradnju', 'Selam alejkum,

hvala ti na interesu za saradnju s AhiBizzom.

Napiši nam ukratko:

1. čime se baviš i gdje,
2. šta predlažeš,
3. šta od toga imaju članovi AhiBizza.

Kad pregledamo prijedlog, javljamo ti se da dogovorimo razgovor.', 19),
('Članarine i saradnja', 'Hvala na prijedlogu', 'Hvala ti na prijedlogu', 'Selam alejkum,

hvala ti na prijedlogu: {{prijedlog}}.

Zapisali smo ga i uzimamo ga u obzir kad budemo birali šta sljedeće radimo.

Ako imaš još ideja, uvijek nam piši.', 20);
