-- Category tree of 2026-12-02 (owner decisions 1-3, a rename of 2026-12-03): every kind of
-- business in Bosnia and Herzegovina finds its place, still two levels (a main category,
-- then its subcategories).
-- Nothing is deleted and no id or slug changes. Most live main categories were made by the
-- owner in the app, so they are found by slug; on a database that lacks one, its new
-- subcategories are left out. The file can run again: inserts skip a slug that exists and a
-- move skips a row that is already in place.

-- 1. New main categories. Each id is fixed per slug, so every database gets the same rows.
INSERT INTO directory_category(id,name,slug)
SELECT v.id::uuid, v.name, v.slug
  FROM (VALUES
    ('9e258087-f1bd-4cb1-bd16-9f493858ee11', 'namirnice', 'Namirnice'),
    ('2d669a62-2b00-43cc-a355-53f06d10055f', 'zdravstvo', 'Zdravstvo'),
    ('a933a59e-5d2a-4d74-aad3-9affb24f169b', 'ljubimci-i-veterina', 'Ljubimci i veterina'),
    ('f79f1655-e60c-4d13-a282-dc63f36b2747', 'popravke-i-licne-usluge', 'Popravke i lične usluge'),
    ('d1f04e9f-0224-4adf-8890-4fd9acc70059', 'gradjevina-i-nekretnine', 'Građevina i nekretnine'),
    ('885dd0fb-0f0b-4a6c-a57d-550757450be2', 'obrazovanje-i-djeca', 'Obrazovanje i djeca'),
    ('33e676c5-ee36-4aff-9efb-4797127df19b', 'poslovne-usluge', 'Poslovne usluge'),
    ('5bcf4321-5971-4c06-919a-d48d2911b814', 'it-i-marketing', 'IT i marketing'),
    ('604692f1-c73e-4fed-a80e-4b8e4b069492', 'vjencanja-i-dogadjaji', 'Vjenčanja i događaji'),
    ('40b6eec9-7ab4-46ea-b879-84a29a71bb9a', 'transport-i-logistika', 'Transport i logistika'),
    ('8390580a-35bc-45d0-8884-74d9466e0f1a', 'ciscenje-i-odrzavanje', 'Čišćenje i održavanje'),
    ('debc7c2d-f97b-42ed-8abf-26af1daf64ad', 'poljoprivreda', 'Poljoprivreda'),
    ('36b05f47-01b6-4f2a-9b41-722a246c7fb7', 'turizam-i-putovanja', 'Turizam i putovanja'),
    ('c8ecb092-48da-4afd-a4bd-c615108236d6', 'sport-i-rekreacija', 'Sport i rekreacija'),
    ('4d6378c2-110d-478b-9ead-5627c3bcdd2a', 'islamske-potrebe', 'Islamske potrebe')
  ) AS v(id,slug,name)
ON CONFLICT (slug) DO NOTHING;

-- 2. New subcategories under a main category found by slug. None is a vehicle rental or
-- accommodation kind; Smještaj gets none.
INSERT INTO directory_category(id,name,slug,parent_id)
SELECT v.id::uuid, v.name, v.slug, p.id
  FROM (VALUES
    ('dae05c56-2c73-4b79-bf5e-fa90a7214d1b', 'ugostiteljski-objekti', 'ugostiteljski-objekti-cevabdzinica', 'Ćevabdžinica'),
    ('20b3cfc1-10ce-4091-861a-720e93ebfc77', 'ugostiteljski-objekti', 'ugostiteljski-objekti-pecenjara', 'Pečenjara'),
    ('e266ee14-b81b-4427-b6b5-1974f5984a35', 'ugostiteljski-objekti', 'ugostiteljski-objekti-buregdzinica', 'Buregdžinica'),
    ('ec592d3a-5dd8-4174-a130-de967a6f11ee', 'ugostiteljski-objekti', 'ugostiteljski-objekti-ascinica', 'Aščinica'),
    ('0887bcb8-e21f-4330-ab75-3ab3c169055d', 'ugostiteljski-objekti', 'ugostiteljski-objekti-riblji-restoran', 'Riblji restoran'),
    ('315a0f3d-5909-4150-837d-e478d0773adb', 'ugostiteljski-objekti', 'ugostiteljski-objekti-internacionalna-kuhinja', 'Internacionalna kuhinja'),
    ('522ccd02-dbe6-45bc-ac05-505ce800a00c', 'ugostiteljski-objekti', 'ugostiteljski-objekti-cajdzinica', 'Čajdžinica'),
    ('0204ddfd-bc7c-4539-a7e9-fb676839c672', 'ugostiteljski-objekti', 'ugostiteljski-objekti-dostava-hrane', 'Dostava hrane'),
    ('65ed3fcd-5711-45b3-be9e-60e9a9199242', 'namirnice', 'namirnice-market', 'Market i supermarket'),
    ('449ead0f-d3e0-487f-8a9d-8e3fe1894126', 'namirnice', 'namirnice-voce-i-povrce', 'Voće i povrće'),
    ('6fdbe9e3-78e0-4d30-abc7-f4d6fd2dc9df', 'namirnice', 'namirnice-ribarnica', 'Ribarnica'),
    ('e008bb57-91ce-413c-8166-2535ded8415a', 'namirnice', 'namirnice-mlijecni-proizvodi', 'Mliječni proizvodi i sirevi'),
    ('0c2a30f5-fefd-40db-ab62-b8412650ab94', 'namirnice', 'namirnice-kafa-i-caj', 'Kafa i čaj'),
    ('4336837a-53af-421e-ba2a-454d2a9ff2fd', 'namirnice', 'namirnice-zdrava-hrana', 'Zdrava hrana'),
    ('dbee5297-d807-4f37-a8e3-4acce2637e48', 'namirnice', 'namirnice-orasasti-plodovi', 'Orašasti plodovi i sušeno voće'),
    ('b26f2c51-1c94-4d9d-b29e-90368ed4a436', 'namirnice', 'namirnice-domaci-proizvodi', 'Domaći proizvodi'),
    ('0e3ae0eb-c0e2-4119-8c38-bbd452df1bb4', 'namirnice', 'namirnice-torte-po-narudzbi', 'Torte i kolači po narudžbi'),
    ('be27005f-3bcb-429f-a796-e93fdc0398b3', 'ljepota-i-zdravlje', 'ljepota-i-zdravlje-berberin', 'Berberin'),
    ('4cded527-65e8-4e10-b3c1-49ec1420f6bd', 'ljepota-i-zdravlje', 'ljepota-i-zdravlje-kozmeticki-salon', 'Kozmetički salon'),
    ('d33ef903-a81f-4cf0-ae3a-303ccee06975', 'ljepota-i-zdravlje', 'ljepota-i-zdravlje-manikir-i-pedikir', 'Manikir i pedikir'),
    ('5027b3a7-6164-4421-aa08-34034b52ade1', 'ljepota-i-zdravlje', 'ljepota-i-zdravlje-sminka', 'Šminkanje'),
    ('aad90836-418d-4d87-919b-336503e45054', 'ljepota-i-zdravlje', 'ljepota-i-zdravlje-depilacija', 'Depilacija'),
    ('8638c57f-8e5e-455b-a73b-b6dd7bb3a88b', 'ljepota-i-zdravlje', 'ljepota-i-zdravlje-trepavice-i-obrve', 'Trepavice i obrve'),
    ('a07b2c35-b61a-4903-b545-c37911f7749b', 'ljepota-i-zdravlje', 'ljepota-i-zdravlje-spa-i-hamam', 'Spa, sauna i hamam'),
    ('ed19363f-e102-4aa6-a760-fe809d2f3d04', 'ljepota-i-zdravlje', 'ljepota-i-zdravlje-parfumerija', 'Parfumerija i kozmetika'),
    ('2ed8a10b-a143-4b55-b935-2ac37d8aaaf2', 'zdravstvo', 'zdravstvo-stomatolog', 'Stomatolog'),
    ('edfaa0b3-4849-444f-ab19-ec6075f9276b', 'zdravstvo', 'zdravstvo-zubotehnicki-laboratorij', 'Zubotehnički laboratorij'),
    ('3cb43836-db45-4b1c-8c56-d4935b96d064', 'zdravstvo', 'zdravstvo-ljekar-opce-prakse', 'Ljekar opće prakse'),
    ('c54a0f74-c3a4-44ec-9299-5ae806c3fc7a', 'zdravstvo', 'zdravstvo-pedijatar', 'Pedijatar'),
    ('eb9246c2-a62c-4728-9b44-eda49e381abe', 'zdravstvo', 'zdravstvo-ginekolog', 'Ginekolog'),
    ('903fe5b1-abe9-48df-87ca-8ff7fde71e63', 'zdravstvo', 'zdravstvo-interna-medicina', 'Interna medicina i kardiologija'),
    ('6e79caa9-7505-493e-af2f-4c116734aa6f', 'zdravstvo', 'zdravstvo-dermatolog', 'Dermatolog'),
    ('c8f03fd4-ef4f-4f25-9c52-bac8e51a4f78', 'zdravstvo', 'zdravstvo-ocna-ordinacija', 'Očna ordinacija'),
    ('c5c9a50d-c8a4-44c7-b45c-5802cd3f3846', 'zdravstvo', 'zdravstvo-orl-ordinacija', 'ORL ordinacija'),
    ('e3aebdf3-ebec-42d8-89ac-4639670d850c', 'zdravstvo', 'zdravstvo-ortoped', 'Ortoped'),
    ('0fe35dca-17f4-4afe-a661-2fea8f2fd26b', 'zdravstvo', 'zdravstvo-neurolog', 'Neurolog'),
    ('12bb9d41-10bc-47b8-ad86-0a226ca4e3ed', 'zdravstvo', 'zdravstvo-psihijatar', 'Psihijatar'),
    ('7ace6858-05cf-407c-8ca5-a57ca30fe362', 'zdravstvo', 'zdravstvo-psiholog', 'Psiholog i psihoterapija'),
    ('8cd75abe-6de8-432e-811f-98503ce80d44', 'zdravstvo', 'zdravstvo-poliklinika', 'Poliklinika'),
    ('bedd79e5-65e7-4616-ba97-6ca68b784738', 'zdravstvo', 'zdravstvo-laboratorij', 'Laboratorij'),
    ('f28ed27e-d48d-4020-9dfc-bca3f7295fa5', 'zdravstvo', 'zdravstvo-radiologija-i-ultrazvuk', 'Radiologija i ultrazvuk'),
    ('e17ea778-a95e-43ef-a868-7167934087ec', 'zdravstvo', 'zdravstvo-fizioterapija', 'Fizioterapija'),
    ('1c89285c-56d7-4796-841f-0d9430298f69', 'zdravstvo', 'zdravstvo-estetska-medicina', 'Estetska medicina'),
    ('a28d59ae-a034-4c85-a897-1064c9bb02ea', 'zdravstvo', 'zdravstvo-apoteka', 'Apoteka'),
    ('feb70e21-1c4f-47b2-baec-1f443b54969a', 'zdravstvo', 'zdravstvo-optika', 'Optika'),
    ('d39ceb2e-bf9b-4edd-a4ba-fc2079ccde7a', 'zdravstvo', 'zdravstvo-logoped', 'Logoped'),
    ('1d21e653-3730-46be-b847-ffe3fbbdc0bc', 'zdravstvo', 'zdravstvo-nutricionista', 'Nutricionista'),
    ('5f862da4-3f66-430c-ae43-0fb0d14ebaf8', 'zdravstvo', 'zdravstvo-medicinska-pomagala', 'Medicinska pomagala'),
    ('3757eccf-3806-4704-8b8b-2f6dd50a7659', 'zdravstvo', 'zdravstvo-kucna-njega', 'Kućna njega'),
    ('cade6842-f988-4bd3-9c19-d302c3b7e057', 'zdravstvo', 'zdravstvo-dom-za-starije', 'Dom za starije'),
    ('bf9d8af5-87d7-4506-bf45-fb5bd453532e', 'ljubimci-i-veterina', 'ljubimci-i-veterina-veterinarska-ambulanta', 'Veterinarska ambulanta'),
    ('20c23840-1536-454e-8c05-773613525cc3', 'ljubimci-i-veterina', 'ljubimci-i-veterina-pet-shop', 'Pet shop'),
    ('86a8ebfe-8d86-42b6-a556-c29f342a4bc1', 'ljubimci-i-veterina', 'ljubimci-i-veterina-njega-ljubimaca', 'Šišanje i njega ljubimaca'),
    ('886c2542-c40f-40a7-9579-95245afceae9', 'ljubimci-i-veterina', 'ljubimci-i-veterina-pansion-za-ljubimce', 'Pansion za ljubimce'),
    ('decef062-99e5-4942-a851-c97550f1ae99', 'ljubimci-i-veterina', 'ljubimci-i-veterina-dresura', 'Dresura pasa'),
    ('b464c5ef-8739-4478-b262-aab113da048a', 'ljubimci-i-veterina', 'ljubimci-i-veterina-akvaristika', 'Akvaristika i ptice'),
    ('afc73490-ae6d-4409-b448-656b35563cca', 'auto-moto-servisi', 'auto-moto-servisi-vulkanizer', 'Vulkanizer'),
    ('0aeebc31-313c-4965-8e99-fe0736b15e30', 'auto-moto-servisi', 'auto-moto-servisi-autolimar', 'Autolimar'),
    ('4caa67a6-782e-4c36-8983-24b521f990c2', 'auto-moto-servisi', 'auto-moto-servisi-autolakirer', 'Autolakirer'),
    ('be8a6b4a-126e-4973-a76e-f0361d4305f7', 'auto-moto-servisi', 'auto-moto-servisi-auto-praonica', 'Auto praonica i detailing'),
    ('13cc45cd-42d0-4012-9c49-b41c3cedc083', 'auto-moto-servisi', 'auto-moto-servisi-tehnicki-pregled', 'Tehnički pregled i registracija'),
    ('4b5b7063-d00f-41b0-a438-5beea9d3937d', 'auto-moto-servisi', 'auto-moto-servisi-auto-dijelovi', 'Auto dijelovi'),
    ('f516513a-080c-4649-9081-db71ab43698b', 'auto-moto-servisi', 'auto-moto-servisi-auto-otpad', 'Auto otpad'),
    ('2d3268a0-d86f-474e-93b1-9426827aa90f', 'auto-moto-servisi', 'auto-moto-servisi-auto-stakla', 'Auto stakla'),
    ('638cb545-7b4f-4e2b-a666-77f96c8966a7', 'auto-moto-servisi', 'auto-moto-servisi-auto-klima', 'Auto klima'),
    ('046795de-8fd7-42ee-9079-d5e764c6d405', 'auto-moto-servisi', 'auto-moto-servisi-auto-plin', 'Auto plin'),
    ('66f70a00-24e7-4f36-acb4-afd3a4b31354', 'auto-moto-servisi', 'auto-moto-servisi-auto-presvlake', 'Auto presvlake'),
    ('da19cd39-2aa5-4b29-aa1b-935659c7bc84', 'auto-moto-servisi', 'auto-moto-servisi-auto-skola', 'Auto škola'),
    ('ef23a047-f0eb-4ec1-b824-15770bd12654', 'auto-moto-servisi', 'auto-moto-servisi-slep-sluzba', 'Šlep služba'),
    ('95c328cb-0307-4821-9339-eb758a20da4a', 'auto-moto-servisi', 'auto-moto-servisi-prodaja-vozila', 'Prodaja vozila'),
    ('550cd8d1-44ca-4626-afb9-324c6bd7a271', 'auto-moto-servisi', 'auto-moto-servisi-moto-servis', 'Moto servis i oprema'),
    ('7277f353-fada-471b-ab8a-d37c4f91823e', 'auto-moto-servisi', 'auto-moto-servisi-servis-kamiona', 'Servis kamiona i mašina'),
    ('a8fcf8db-dc74-4787-b5e8-033e20ed6e38', 'auto-moto-servisi', 'auto-moto-servisi-benzinska-pumpa', 'Benzinska pumpa'),
    ('54feec01-93a7-4f01-abe4-54cec53b0410', 'servisi', 'servisi-elektricar', 'Električar'),
    ('53aa7b8e-73c8-40f6-a619-fb5329b06834', 'servisi', 'servisi-tesar', 'Tesar'),
    ('82f8aca1-e278-4c97-a924-dc1ce4f72d91', 'servisi', 'servisi-stolar', 'Stolar'),
    ('87353d48-1215-45c1-99f1-e57a92a9089d', 'servisi', 'servisi-bravar', 'Bravar'),
    ('c3d5f53f-bdba-4508-87d3-7cb0041d6ee3', 'servisi', 'servisi-limar', 'Limar'),
    ('6ea4a819-4e2f-461a-aae4-819a63f2d8fb', 'servisi', 'servisi-krovopokrivac', 'Krovopokrivač'),
    ('9d68714c-a55d-4fea-85c1-4dfca9bf5ef7', 'servisi', 'servisi-parketar', 'Parketar'),
    ('75c6df65-4baf-4a9d-8978-4d173c956391', 'servisi', 'servisi-staklar', 'Staklar'),
    ('d5dcb45b-c8f0-4339-ad3e-66d42a2e75d6', 'servisi', 'servisi-tapetar', 'Tapetar'),
    ('205eb356-ed0a-498f-8846-2fb5e305f357', 'servisi', 'servisi-fasader', 'Fasader'),
    ('859e61f0-20a1-4549-889f-c32edff10351', 'servisi', 'servisi-gipsar', 'Gipsar i suhi zid'),
    ('69bc2e30-1a57-471f-afa7-6b367f6815e1', 'servisi', 'servisi-izolacije', 'Izolacije i hidroizolacija'),
    ('664e0056-979a-4d01-8ab7-9b664c6c677f', 'servisi', 'servisi-dimnjacar', 'Dimnjačar'),
    ('12ecf2df-adf4-42ea-bf5c-35c60b50174b', 'servisi', 'servisi-kucni-majstor', 'Kućni majstor'),
    ('bc13da92-0bf8-447d-89aa-446f879807bb', 'servisi', 'servisi-alarm-i-video-nadzor', 'Alarm i video nadzor'),
    ('38ecd554-5246-42b5-92cc-14a6d0e3fe3a', 'servisi', 'servisi-solarni-paneli', 'Solarni paneli'),
    ('40437dab-6b76-40f5-bc63-dc80aa642cf2', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-servis-mobitela', 'Servis mobitela'),
    ('52468323-8f1f-431b-acaa-2b7489a7d77f', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-servis-racunara', 'Servis računara'),
    ('a26b5e45-fcf9-4f4e-bb71-7e7d70df4d23', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-servis-bijele-tehnike', 'Servis bijele tehnike'),
    ('6bbbc1c2-bde0-40d7-8931-00e85f29ce0b', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-servis-elektronike', 'Servis TV i elektronike'),
    ('3a4f0936-f995-4c9d-939f-d39c1b4f6627', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-servis-bicikala', 'Servis bicikala'),
    ('4332beaf-6a1d-400f-a7bc-a15d4f821d76', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-krojac', 'Krojač i prepravke'),
    ('63b809ac-7029-4878-97ca-5cf68a03e15b', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-obucar', 'Obućar'),
    ('023e00f4-a724-4a2c-8607-b82e9bb8c6da', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-kljucar', 'Ključar'),
    ('70937754-9143-4a4f-a0aa-1454df75c9af', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-hemijska-cistionica', 'Čistionica i praonica veša'),
    ('b3223e32-cf96-43d2-a948-8cbfd63be2ae', 'popravke-i-licne-usluge', 'popravke-i-licne-usluge-urar', 'Urar'),
    ('b511937c-fbac-4445-8aba-c5f62581fb19', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-unutrasnji-dizajn', 'Unutrašnji dizajn'),
    ('c34131d9-bb9a-4242-95ee-4595b5bc28e9', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-agencija-za-nekretnine', 'Agencija za nekretnine'),
    ('c3816a28-53b6-4819-a5a5-dcf2671af04e', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-upravitelj-zgrada', 'Upravitelj zgrada'),
    ('44fffbb4-93aa-4d4f-a645-45a9c5696fe1', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-geodeta', 'Geodeta'),
    ('f2e247c9-c24d-4545-9b20-a08ec7780528', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-gradjevinski-materijal', 'Građevinski materijal'),
    ('75b40aa6-54c9-4f1c-8f31-bf4b27238aa5', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-kamen-i-mermer', 'Kamen i mermer'),
    ('e893cbe7-a040-4006-be40-d811c1e051bf', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-iskopi', 'Iskopi i zemljani radovi'),
    ('715384f0-4d50-4b76-9284-d644d01d72b7', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-najam-masina', 'Najam građevinskih mašina'),
    ('30afe0be-820c-4f0f-b16d-40421ebc4b7f', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-montazne-kuce', 'Montažne kuće'),
    ('513159e4-f19c-4f79-912d-15eccc4f4eae', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-bazeni', 'Bazeni'),
    ('acfefd11-2463-4146-a7e9-af8205bcc0c0', 'gradjevina-i-nekretnine', 'gradjevina-i-nekretnine-procjena-nekretnina', 'Procjena nekretnina'),
    ('9d154c2b-a4e9-45db-b851-869aa14414f3', 'sve-za-dom', 'sve-za-dom-kuhinje-po-mjeri', 'Kuhinje po mjeri'),
    ('154ccfc6-72d7-46ef-a198-976a26776c87', 'sve-za-dom', 'sve-za-dom-masivni-namjestaj', 'Masivni namještaj'),
    ('3457c5eb-4f3a-4e5f-b70d-c33533a35a1f', 'sve-za-dom', 'sve-za-dom-madraci-i-posteljina', 'Madraci i posteljina'),
    ('4d421e98-6203-4f48-86f8-ae8187606d39', 'sve-za-dom', 'sve-za-dom-zavjese', 'Zavjese i garnišne'),
    ('e8c8b53a-e115-4838-96c5-23328601eb77', 'sve-za-dom', 'sve-za-dom-rasvjeta', 'Rasvjeta'),
    ('f760de72-e17b-460c-a410-e4d2cc0054e0', 'sve-za-dom', 'sve-za-dom-kupatila', 'Kupatila i sanitarije'),
    ('06d647a7-0f54-4fce-b12d-bd2061d7dcc8', 'sve-za-dom', 'sve-za-dom-podne-obloge', 'Podne obloge'),
    ('4fd95c29-c1ed-40c9-b25c-5d675af19170', 'sve-za-dom', 'sve-za-dom-vrata', 'Vrata'),
    ('560e9a4c-c56d-4ab0-83a9-a3eb588f3047', 'sve-za-dom', 'sve-za-dom-ogrjev', 'Ogrjev'),
    ('077f7105-13c1-4d0f-ab5b-90eb266eb293', 'sve-za-dom', 'sve-za-dom-kucne-potrepstine', 'Kućne potrepštine'),
    ('5c1a266a-c2ea-4625-a88e-a47dfc0823e5', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-obuca', 'Obuća'),
    ('1480e55e-866f-445c-a36e-46dccdaa2aa6', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-zlatara', 'Zlatara i nakit'),
    ('678c8321-042a-4229-8579-52ea9b13a924', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-knjizara-i-papirnica', 'Knjižara i papirnica'),
    ('6b14c919-77b0-45ca-8510-ec9e240631db', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-kiosk', 'Kiosk'),
    ('c1841c9c-e168-457e-a9f3-a593f5262041', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-cvjecara', 'Cvjećara'),
    ('e6400fb6-a28d-4020-85c5-2c10c7d65a68', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-pokloni-i-suveniri', 'Pokloni i suveniri'),
    ('e5bd39a8-21dd-4287-90df-19a5db86187e', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-zeljezarija', 'Željezarija i alati'),
    ('5d1d7bba-0245-407a-a911-d95aa1d9ad5c', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-boje-i-lakovi', 'Boje i lakovi'),
    ('e412a782-03c2-4d83-beba-4fa26b0971b3', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-drogerija', 'Drogerija'),
    ('c0e5f374-f9a6-48bc-923f-108108544f6e', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-second-hand', 'Polovna roba'),
    ('49c7f4eb-3edc-4346-ad54-2c83945adb59', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-online-trgovina', 'Online trgovina'),
    ('88789a61-19d8-452f-83cf-d7fc667336f3', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-uvoz-i-izvoz', 'Uvoz i izvoz'),
    ('e2d56b97-36cf-48e6-b15c-7eb79554fcc3', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-obrada-metala', 'Obrada metala'),
    ('51fd4b7c-6171-4410-b5ef-6bf072270178', 'proizvodnja-i-trgovina', 'proizvodnja-i-trgovina-prerada-drveta', 'Prerada drveta'),
    ('a8680b7a-1bbe-43ba-9ec4-87721d85dc03', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-skola-stranih-jezika', 'Škola stranih jezika'),
    ('63be6335-bf66-49f3-bd66-87e623d0ecb6', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-instrukcije', 'Instrukcije'),
    ('05e0bcd2-8d1c-46dd-bd23-2f3f39c74df0', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-informaticki-kursevi', 'Informatički kursevi'),
    ('863838eb-ecc5-4202-a43e-871072603da5', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-strucne-obuke', 'Stručne obuke i prekvalifikacija'),
    ('2e39a4da-7569-48d3-8cac-b1098ccd55d1', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-privatna-skola', 'Privatna škola'),
    ('ee33eab9-74bd-4401-8e7e-c630bc541c0c', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-privatni-fakultet', 'Privatni fakultet'),
    ('4fe0d1a6-552c-4f5a-b7a5-1c42f5cd6a7c', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-muzicka-skola', 'Muzička škola'),
    ('91d25405-47bf-4e97-b2fe-2d54b5f58a5d', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-vrtic', 'Vrtić'),
    ('a6c3deac-e621-4a35-8207-436b3f680686', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-igraonica', 'Igraonica i rođendaonica'),
    ('c0ccc487-7ac3-4d1a-b8f4-405b507bfb8a', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-produzeni-boravak', 'Produženi boravak'),
    ('ec70bcff-a4bd-450e-9ce8-bd4ce9d7bcda', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-cuvanje-djece', 'Čuvanje djece'),
    ('10b38af7-5e25-4ded-a2a5-0a4b689cedf1', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-djecije-radionice', 'Dječije radionice'),
    ('fcc15ee7-4e5a-4467-9b9e-7748bffc0615', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-animatori', 'Animatori za djecu'),
    ('ed4fc391-61a5-480e-8d77-858712703fae', 'obrazovanje-i-djeca', 'obrazovanje-i-djeca-djecija-oprema', 'Dječija oprema i igračke'),
    ('bce26e2d-74df-460a-b678-389f19aac46f', 'poslovne-usluge', 'poslovne-usluge-advokat', 'Advokat'),
    ('a152ebe6-66d2-4b35-ab1a-c417a2c7f4e4', 'poslovne-usluge', 'poslovne-usluge-notar', 'Notar'),
    ('b64b04e3-1809-4ece-b05d-d137242ce65c', 'poslovne-usluge', 'poslovne-usluge-racunovodstvo', 'Računovodstvo i knjigovodstvo'),
    ('6d4e3d25-e7ce-4cbe-b0bd-8f0846c6ed82', 'poslovne-usluge', 'poslovne-usluge-prevodilac', 'Prevodilac i sudski tumač'),
    ('053e3f5c-2634-4ec0-b2b3-025227ffcbde', 'poslovne-usluge', 'poslovne-usluge-osiguranje', 'Osiguranje'),
    ('d19436ff-72d1-4ba9-afdb-c4d8dab56525', 'poslovne-usluge', 'poslovne-usluge-agencija-za-zaposljavanje', 'Agencija za zapošljavanje'),
    ('8b07bdbd-401e-4f2d-b0db-e7531b21b147', 'poslovne-usluge', 'poslovne-usluge-osnivanje-firmi', 'Osnivanje i registracija firmi'),
    ('b23cb0c3-e974-4176-b78e-909846ea5957', 'poslovne-usluge', 'poslovne-usluge-sudski-vjestak', 'Sudski vještak'),
    ('b828c8d2-9ac7-4759-acdd-3d52d628f77e', 'poslovne-usluge', 'poslovne-usluge-mjenjacnica', 'Mjenjačnica'),
    ('6833d7cb-89da-4af4-b9ab-7eb3f2dd25ad', 'poslovne-usluge', 'poslovne-usluge-zastitarska-agencija', 'Zaštitarska agencija'),
    ('a4b6e668-74df-426b-a84d-e415837aea0f', 'poslovne-usluge', 'poslovne-usluge-zastita-na-radu', 'Zaštita na radu i od požara'),
    ('87f1c6c1-fb3b-4d06-af7e-8edd3433da82', 'poslovne-usluge', 'poslovne-usluge-kancelarije-i-coworking', 'Kancelarije i coworking'),
    ('e7d87cb1-b0ff-4191-8ef8-9559fee85837', 'it-i-marketing', 'it-i-marketing-izrada-web-stranica', 'Izrada web stranica'),
    ('f4fb46be-f19c-4034-9281-9023534bd7c1', 'it-i-marketing', 'it-i-marketing-razvoj-softvera', 'Razvoj softvera i aplikacija'),
    ('b4fef413-7147-4fb3-bbb6-0771cd118cd4', 'it-i-marketing', 'it-i-marketing-digitalni-marketing', 'Društvene mreže i digitalni marketing'),
    ('c6dc9f82-3634-4b67-ab14-49225be1180c', 'it-i-marketing', 'it-i-marketing-graficki-dizajn', 'Grafički dizajn'),
    ('c05ab8c0-2148-4a7c-b661-ef45336200a7', 'it-i-marketing', 'it-i-marketing-stamparija', 'Štamparija'),
    ('62a8df41-563f-484d-aea9-2ab6f340ec0d', 'it-i-marketing', 'it-i-marketing-reklame-i-natpisi', 'Reklame i natpisi'),
    ('811488e9-4c6c-4c99-b40a-b26ed567841f', 'it-i-marketing', 'it-i-marketing-fotokopirnica', 'Fotokopirnica i print'),
    ('025125eb-40be-4257-ae33-426665d3fb83', 'it-i-marketing', 'it-i-marketing-video-produkcija', 'Video produkcija'),
    ('e0caa16b-f8cf-449e-a28c-fc490cb5ac29', 'it-i-marketing', 'it-i-marketing-mediji', 'Radio, TV i portali'),
    ('bfc18e8d-c33e-4084-baba-abafe4aeddc8', 'vjencanja-i-dogadjaji', 'vjencanja-i-dogadjaji-sale', 'Sale za vjenčanja i proslave'),
    ('1a425f05-0461-49e4-adb0-dbe9b1d08880', 'vjencanja-i-dogadjaji', 'vjencanja-i-dogadjaji-organizacija', 'Organizacija vjenčanja i događaja'),
    ('4d69f59c-5f36-4d5a-b47f-8e4450ae7bd2', 'vjencanja-i-dogadjaji', 'vjencanja-i-dogadjaji-catering', 'Catering'),
    ('4ce841a3-ae6e-418f-bc36-830ed7f93a3b', 'vjencanja-i-dogadjaji', 'vjencanja-i-dogadjaji-fotograf', 'Fotograf i snimatelj'),
    ('720aab64-8733-46df-95d8-0d2d62fea953', 'vjencanja-i-dogadjaji', 'vjencanja-i-dogadjaji-muzika', 'Muzika za proslave'),
    ('a0894e33-939b-4a5c-9583-b50fc47e38a6', 'vjencanja-i-dogadjaji', 'vjencanja-i-dogadjaji-dekoracija', 'Dekoracija proslava'),
    ('4cd14ec2-5ccd-4c2a-b18e-56b48c5515d0', 'vjencanja-i-dogadjaji', 'vjencanja-i-dogadjaji-svecana-odjeca', 'Vjenčanice i svečana odjeća'),
    ('e5284771-5c25-42d5-8af6-557f26c05f31', 'vjencanja-i-dogadjaji', 'vjencanja-i-dogadjaji-najam-opreme', 'Najam opreme za događaje'),
    ('2c34b72f-0f61-49f6-8528-4b270bdf00c7', 'transport-i-logistika', 'transport-i-logistika-taksi', 'Taksi'),
    ('e07a2e49-593c-47c7-929a-90a821cb483b', 'transport-i-logistika', 'transport-i-logistika-kurirska-sluzba', 'Kurirska služba i dostava'),
    ('6df059e6-7f27-4ca4-937b-5d213ea0d4bc', 'transport-i-logistika', 'transport-i-logistika-prijevoz-robe', 'Prijevoz robe'),
    ('5b1e4215-476b-48bc-a42b-66846e5db9fa', 'transport-i-logistika', 'transport-i-logistika-prijevoz-putnika', 'Autobusni i kombi prijevoz'),
    ('220f6d1c-787f-4556-b1de-c1ac85387487', 'transport-i-logistika', 'transport-i-logistika-spedicija', 'Špedicija i carina'),
    ('1e0e4adf-b4ea-4b03-933c-9820c337491e', 'transport-i-logistika', 'transport-i-logistika-skladistenje', 'Skladištenje'),
    ('8661c791-f487-4616-b02f-5b51b122268f', 'transport-i-logistika', 'transport-i-logistika-parking', 'Parking i garaže'),
    ('46533e7e-a4d9-4b13-a350-8af0dc4536ee', 'ciscenje-i-odrzavanje', 'ciscenje-i-odrzavanje-dubinsko-pranje', 'Dubinsko pranje namještaja'),
    ('f1adfd56-59c4-41d3-a41c-6c2ecd244b18', 'ciscenje-i-odrzavanje', 'ciscenje-i-odrzavanje-pranje-tepiha', 'Pranje tepiha'),
    ('48df821a-14aa-42a9-859b-5da1dddeeaa1', 'ciscenje-i-odrzavanje', 'ciscenje-i-odrzavanje-dezinsekcija', 'Dezinsekcija i deratizacija'),
    ('a7678107-5973-4e8d-8b06-b61c1f7cca53', 'ciscenje-i-odrzavanje', 'ciscenje-i-odrzavanje-basta', 'Održavanje bašte i okućnice'),
    ('9f882f32-0ee2-4fad-b226-0a27a3be49f8', 'ciscenje-i-odrzavanje', 'ciscenje-i-odrzavanje-pranje-stakala', 'Pranje stakala i fasada'),
    ('b603bf06-2798-43b7-9e7d-52b508f6050e', 'ciscenje-i-odrzavanje', 'ciscenje-i-odrzavanje-odvoz-otpada', 'Odvoz otpada'),
    ('4d93c5f8-5bdb-4c77-99b0-d841d9ccff85', 'ciscenje-i-odrzavanje', 'ciscenje-i-odrzavanje-reciklaza', 'Reciklaža i otkup sirovina'),
    ('ad924749-72d8-42d6-a601-d06938710ef4', 'ciscenje-i-odrzavanje', 'ciscenje-i-odrzavanje-odgusenje', 'Odgušenje kanalizacije'),
    ('1cccca7a-510e-464e-9656-68bd6e6acec8', 'poljoprivreda', 'poljoprivreda-poljoprivredna-apoteka', 'Poljoprivredna apoteka'),
    ('6e5cd3d6-ec4a-4217-a886-282e6adacb0d', 'poljoprivreda', 'poljoprivreda-rasadnik', 'Rasadnik i sadnice'),
    ('23c7209b-3f09-403f-8ff0-d939b7e9ea26', 'poljoprivreda', 'poljoprivreda-pcelarstvo', 'Pčelarstvo i med'),
    ('96a02622-4f12-47d9-9ab7-9dd972f19856', 'poljoprivreda', 'poljoprivreda-stocarska-farma', 'Stočarska farma'),
    ('982eb514-5d73-4db6-9065-6e1c7db09b1d', 'poljoprivreda', 'poljoprivreda-peradarstvo', 'Peradarstvo i jaja'),
    ('a637f0ca-7df2-4c2a-b202-1b4ce47b5c5a', 'poljoprivreda', 'poljoprivreda-ribnjak', 'Ribnjak'),
    ('4ae1c365-bf75-4bcd-a64b-bf5a24ee9154', 'poljoprivreda', 'poljoprivreda-vocarstvo', 'Voćarstvo'),
    ('3a3d7e2e-172e-4947-92e2-e73f1dbcdb7a', 'poljoprivreda', 'poljoprivreda-povrtlarstvo', 'Povrtlarstvo i plastenici'),
    ('f1cced48-426f-4b28-9852-e8f58c7969aa', 'poljoprivreda', 'poljoprivreda-sumarstvo', 'Šumarstvo i sječa'),
    ('b4e02b2a-5840-4ffd-9227-fd290ede6f25', 'poljoprivreda', 'poljoprivreda-poljoprivredne-masine', 'Poljoprivredne mašine'),
    ('ce9e5ebe-ce81-48a8-a2b8-889fa1087b05', 'poljoprivreda', 'poljoprivreda-stocna-hrana', 'Stočna hrana'),
    ('3afa2832-d2c2-41f2-b023-cfbb64938f17', 'poljoprivreda', 'poljoprivreda-otkup', 'Otkup poljoprivrednih proizvoda'),
    ('436d43c9-cb6d-4d33-807d-442e0701cc00', 'turizam-i-putovanja', 'turizam-i-putovanja-turisticka-agencija', 'Turistička agencija'),
    ('5331b700-aa40-4423-bd6b-6b71fccbc3a3', 'turizam-i-putovanja', 'turizam-i-putovanja-karte', 'Avio i autobusne karte'),
    ('b2c059f7-6ae1-4b92-ab30-52224ad34ea6', 'turizam-i-putovanja', 'turizam-i-putovanja-turisticki-vodic', 'Turistički vodič'),
    ('8ecbfc37-6988-4250-becc-670b7b735c29', 'turizam-i-putovanja', 'turizam-i-putovanja-izleti', 'Izleti i ture'),
    ('2066bd2b-b8f9-419c-9bca-1aae082629ad', 'turizam-i-putovanja', 'turizam-i-putovanja-avanture', 'Rafting i avanture'),
    ('c91d54b0-c644-4dc0-a8ea-5f1423d5544b', 'sport-i-rekreacija', 'sport-i-rekreacija-teretana', 'Teretana i fitness'),
    ('2c8cb28f-a8f4-4336-a1a6-17ce13470398', 'sport-i-rekreacija', 'sport-i-rekreacija-borilacke-vjestine', 'Borilačke vještine'),
    ('8bde9565-db67-4787-90bb-ad32fbf298d3', 'sport-i-rekreacija', 'sport-i-rekreacija-sportski-klub', 'Sportski klub i škola'),
    ('f980be48-cf53-49d8-b788-be5b6ea8b182', 'sport-i-rekreacija', 'sport-i-rekreacija-bazen', 'Bazen i plivanje'),
    ('d33f1f92-4c69-40f2-ac78-aa1c645a7352', 'sport-i-rekreacija', 'sport-i-rekreacija-najam-terena', 'Najam terena'),
    ('82d6b097-5c47-4de1-91d1-04efaec409e2', 'sport-i-rekreacija', 'sport-i-rekreacija-jahanje', 'Jahanje'),
    ('550872ef-dfac-4fc7-9008-7a6966256b7f', 'sport-i-rekreacija', 'sport-i-rekreacija-strelicarstvo', 'Streličarstvo'),
    ('df285dd0-7a4a-45b6-baea-a26042d31a21', 'sport-i-rekreacija', 'sport-i-rekreacija-sportska-oprema', 'Sportska oprema'),
    ('5ca5d281-702c-4f07-8185-a557d30fa47f', 'sport-i-rekreacija', 'sport-i-rekreacija-bicikli', 'Bicikli i najam'),
    ('6f46e869-651b-4fca-b9bc-d9b1eb5b8cc7', 'islamske-potrebe', 'islamske-potrebe-islamska-knjizara', 'Islamska knjižara i oprema'),
    ('c74e496c-b7ef-411c-8dc5-0bb759bec8b1', 'islamske-potrebe', 'islamske-potrebe-hidzab-moda', 'Hidžab i pokrivena moda'),
    ('39f1102d-38b7-43e3-a2d9-ca2cb0fb8763', 'islamske-potrebe', 'islamske-potrebe-kuran-i-arapski', 'Kur’an i arapski jezik'),
    ('2e6b5908-d8d1-41dd-bfd2-d0f96bccf9af', 'islamske-potrebe', 'islamske-potrebe-hadz-i-umra', 'Hadž i umra'),
    ('55e27f34-fb98-4e51-a44a-337306d201ef', 'islamske-potrebe', 'islamske-potrebe-dzenaza', 'Dženaza i pogrebne usluge'),
    ('c6a31128-d9e1-4085-bc37-32c13b5d7734', 'islamske-potrebe', 'islamske-potrebe-nisani', 'Nišani i nadgrobni spomenici'),
    ('c0a06cfd-c0cc-47c1-8c40-78e0718dad88', 'islamske-potrebe', 'islamske-potrebe-kurban-i-akika', 'Kurban i akika'),
    ('b61c6f80-2a11-45d7-a9dc-f314e8568e37', 'islamske-potrebe', 'islamske-potrebe-kaligrafija', 'Islamska umjetnost i kaligrafija')
  ) AS v(id,parent_slug,slug,name)
  JOIN directory_category p ON p.slug=v.parent_slug AND p.parent_id IS NULL
ON CONFLICT (slug) DO NOTHING;

-- 3. Servisi keeps its id, slug and name (a new name is the owner's call).

-- 4. Live subcategories of Servisi that move to another main category, with their ids and
-- slugs unchanged (home rows, filters and links keep working). A row is found by its slug, or
-- by its name under Servisi when its slug differs on a database; two rows of one name stop
-- the migration instead of moving a guess. Rent a car keeps its own vehicle_rental mark.
DROP TABLE IF EXISTS pg_temp.category_move;
CREATE TEMP TABLE category_move (
    slug text NOT NULL, old_name text NOT NULL, parent_slug text NOT NULL, name text NOT NULL,
    id uuid, parent_id uuid
) ON COMMIT DROP;
INSERT INTO category_move(slug,old_name,parent_slug,name) VALUES
    ('servisi-automehanicar', 'Automehaničar', 'auto-moto-servisi', 'Automehaničar'),
    ('servisi-autoelektricar', 'Autoelektričar', 'auto-moto-servisi', 'Autoelektričar'),
    ('servisi-rent-a-car', 'Rent a car', 'auto-moto-servisi', 'Rent a car'),
    ('servisi-gradjevinske-usluge', 'Građevinske usluge', 'gradjevina-i-nekretnine', 'Građevinske usluge'),
    ('servisi-arhitektura-i-projektovanje', 'Arhitektura i projektovanje', 'gradjevina-i-nekretnine', 'Arhitektura i projektovanje'),
    ('servisi-it-i-digitalne-usluge', 'IT i digitalne usluge', 'it-i-marketing', 'IT i digitalne usluge'),
    ('servisi-marketing-i-poslovno-savjetovanje', 'Marketing i poslovno savjetovanje', 'it-i-marketing', 'Marketing i poslovno savjetovanje'),
    ('servisi-transport-i-selidbe', 'Transport i selidbe', 'transport-i-logistika', 'Transport i selidbe'),
    ('servisi-ciscenje-i-odrzavanje', 'Čišćenje i održavanje', 'ciscenje-i-odrzavanje', 'Čišćenje prostora')
;
UPDATE category_move m SET
    id = COALESCE(
        (SELECT c.id FROM directory_category c WHERE c.slug=m.slug AND c.parent_id IS NOT NULL),
        (SELECT c.id FROM directory_category c JOIN directory_category s ON s.id=c.parent_id
          WHERE s.slug='servisi' AND s.parent_id IS NULL AND c.name=m.old_name)),
    parent_id = (SELECT p.id FROM directory_category p WHERE p.slug=m.parent_slug AND p.parent_id IS NULL);
DELETE FROM category_move m
 WHERE m.id IS NULL OR m.parent_id IS NULL
    OR EXISTS (SELECT 1 FROM directory_category c
                WHERE c.id=m.id AND c.parent_id=m.parent_id AND c.name=m.name);

-- A business's main category follows its subcategory. Changing it would cancel or revoke a
-- paid category promotion (0022, 0054), so a business that holds one stops the migration
-- instead of losing it quietly; the administration settles it first.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM directory_business b JOIN category_move m ON b.subcategory_id=m.id
     WHERE b.category_id<>m.parent_id AND (
       EXISTS (SELECT 1 FROM promotion_order o
                WHERE o.business_id=b.id AND o.kind='category'
                  AND (o.status='pending' OR (o.status='active' AND o.ends_at>clock_timestamp())))
       OR EXISTS (SELECT 1 FROM dodo_test_order d WHERE d.business_id=b.id AND d.status='verified')))
  THEN
    RAISE EXCEPTION 'category_move_has_active_promotion' USING ERRCODE='23514';
  END IF;
END $$;

-- The pair (subcategory, category) of a business refers to (id, parent_id) of a category
-- without ON UPDATE, so it is dropped for the move and added again unchanged, which checks
-- every row. Removed businesses move too: their guard (0031) is off only for this statement
-- block. No version moves and no audit row is written: the owner changed nothing.
ALTER TABLE directory_business DISABLE TRIGGER protect_removed_directory_business;
DO $$
DECLARE
  link text;
BEGIN
  FOR link IN
    SELECT conname FROM pg_constraint
     WHERE conrelid='directory_business'::regclass AND confrelid='directory_category'::regclass
       AND contype='f' AND cardinality(conkey)=2
  LOOP
    EXECUTE format('ALTER TABLE directory_business DROP CONSTRAINT %I', link);
  END LOOP;
END $$;
UPDATE directory_category c SET parent_id=m.parent_id, name=m.name
  FROM category_move m WHERE c.id=m.id;
-- A change waiting for review that sets only the subcategory (another one, or none) keeps the
-- main category the business has now, so it does not follow the move below.
UPDATE directory_business b
   SET editorial_revision=jsonb_set(b.editorial_revision,'{fields,categoryId}',to_jsonb(b.category_id::text))
  FROM category_move m
 WHERE b.subcategory_id=m.id AND b.category_id<>m.parent_id
   AND b.editorial_revision->'fields' ? 'subcategoryId'
   AND NOT (b.editorial_revision->'fields' ? 'categoryId');
UPDATE directory_business b SET category_id=m.parent_id
  FROM category_move m WHERE b.subcategory_id=m.id AND b.category_id<>m.parent_id;
-- A change waiting for review keeps a consistent pair, so approving it still works.
UPDATE directory_business b
   SET editorial_revision=jsonb_set(b.editorial_revision,'{fields,categoryId}',to_jsonb(m.parent_id::text))
  FROM category_move m
 WHERE b.editorial_revision->'fields'->>'subcategoryId'=m.id::text;
ALTER TABLE directory_business ADD CONSTRAINT directory_business_subcategory_id_category_id_fkey
    FOREIGN KEY (subcategory_id, category_id) REFERENCES directory_category(id, parent_id) ON DELETE RESTRICT;
ALTER TABLE directory_business ENABLE TRIGGER protect_removed_directory_business;
DROP TABLE category_move;

-- 5. Zdravlje i ljepota becomes Ljepota i njega (owner, 2026-12-03), next to the separate
-- Zdravstvo. Only the name changes; its id and the slug ljepota-i-zdravlje stay.
UPDATE directory_category SET name='Ljepota i njega'
 WHERE parent_id IS NULL AND slug='ljepota-i-zdravlje' AND name<>'Ljepota i njega';
