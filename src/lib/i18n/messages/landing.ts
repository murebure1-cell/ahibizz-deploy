import type { Messages } from "./types";

// The landing page a guest sees at "/", the pages "AHI ekosistem" and "AHI zajednica" beside it,
// and their own header and footer.
export const landing: Messages = {
  // Header and menu
  "Šta je AhiBizz": ["What is AhiBizz", "Was ist AhiBizz", "ما هو AhiBizz", "AhiBizz nedir"],
  "Za vlasnike": ["For owners", "Für Inhaber", "لأصحاب الأعمال", "Sahipler için"],
  Paketi: ["Packages", "Pakete", "الباقات", "Paketler"],
  Pitanja: ["Questions", "Fragen", "الأسئلة", "Sorular"],
  "AHI ekosistem": ["AHI ecosystem", "AHI-Ökosystem", "منظومة AHI", "AHI ekosistemi"],
  "AHI zajednica": ["AHI community", "AHI-Gemeinschaft", "مجتمع AHI", "AHI topluluğu"],
  "Uđi u AhiBizz": ["Enter AhiBizz", "AhiBizz öffnen", "ادخل إلى AhiBizz", "AhiBizz'e gir"],
  "Podrži AhiBizz": [
    "Support AhiBizz",
    "AhiBizz unterstützen",
    "ادعم AhiBizz",
    "AhiBizz'i destekle",
  ],

  // Heading
  "Lokalne djelatnosti i ljudi, na jednom mjestu": [
    "Local businesses and people, in one place",
    "Lokale Betriebe und Menschen an einem Ort",
    "الأنشطة المحلية والناس في مكان واحد",
    "Yerel işletmeler ve insanlar tek bir yerde",
  ],
  "Bosna i Hercegovina i dijaspora": [
    "Bosnia and Herzegovina and the diaspora",
    "Bosnien und Herzegowina und die Diaspora",
    "البوسنة والهرسك والمهجر",
    "Bosna Hersek ve diaspora",
  ],
  "Lokalne djelatnosti i ljudi, na jednom mjestu.": [
    "Local businesses and people, in one place.",
    "Lokale Betriebe und Menschen an einem Ort.",
    "الأنشطة المحلية والناس في مكان واحد.",
    "Yerel işletmeler ve insanlar tek bir yerde.",
  ],
  "Pronađi restoran, majstora, smještaj ili vozilo u svom gradu. Ako imaš posao, objavi ga i primaj poruke, termine i rezervacije.":
    [
      "Find a restaurant, a tradesman, a place to stay or a vehicle in your town. If you run a business, list it and receive messages, appointments and bookings.",
      "Finde ein Restaurant, einen Handwerker, eine Unterkunft oder ein Fahrzeug in deiner Stadt. Wenn du ein Geschäft hast, veröffentliche es und erhalte Nachrichten, Termine und Buchungen.",
      "اعثر على مطعم أو حِرفي أو مكان إقامة أو مركبة في مدينتك. وإن كان لديك عمل فانشره واستقبل الرسائل والمواعيد والحجوزات.",
      "Şehrinde restoran, usta, konaklama veya araç bul. Bir işin varsa yayınla; mesaj, randevu ve rezervasyon al.",
    ],
  "Aplikacija za Android i iPhone stiže uskoro. Do tada AhiBizz radi u pregledniku.": [
    "The app for Android and iPhone is coming soon. Until then AhiBizz works in the browser.",
    "Die App für Android und iPhone kommt bald. Bis dahin läuft AhiBizz im Browser.",
    "تطبيق أندرويد وآيفون قادم قريبًا. وحتى ذلك الحين يعمل AhiBizz في المتصفح.",
    "Android ve iPhone uygulaması yakında geliyor. O zamana kadar AhiBizz tarayıcıda çalışır.",
  ],
  // While the app is closed until the opening
  "Otvaramo uskoro. Registruj se i javljamo ti emailom kad otvorimo.": [
    "We open soon. Sign up and we will e-mail you when we open.",
    "Wir öffnen bald. Registriere dich und wir schreiben dir per E-Mail, wenn wir öffnen.",
    "نفتتح قريبًا. أنشئ حسابًا وسنراسلك بالبريد الإلكتروني عند الافتتاح.",
    "Yakında açılıyoruz. Kayıt ol, açıldığımızda sana e-postayla haber verelim.",
  ],
  "Registruj se i javljamo ti emailom kad otvorimo.": [
    "Sign up and we will e-mail you when we open.",
    "Registriere dich und wir schreiben dir per E-Mail, wenn wir öffnen.",
    "أنشئ حسابًا وسنراسلك بالبريد الإلكتروني عند الافتتاح.",
    "Kayıt ol, açıldığımızda sana e-postayla haber verelim.",
  ],

  // The picture of the app beside the heading
  "Šta tražiš danas?": [
    "What are you looking for today?",
    "Was suchst du heute?",
    "عمَّ تبحث اليوم؟",
    "Bugün ne arıyorsun?",
  ],
  "Restoran, frizer, apartman…": [
    "Restaurant, hairdresser, apartment…",
    "Restaurant, Friseur, Apartment…",
    "مطعم، حلاق، شقة…",
    "Restoran, kuaför, daire…",
  ],
  Hrana: ["Food", "Essen", "طعام", "Yemek"],
  Vozila: ["Vehicles", "Fahrzeuge", "مركبات", "Araçlar"],
  Ljepota: ["Beauty", "Beauty", "تجميل", "Güzellik"],
  Majstori: ["Tradesmen", "Handwerker", "حِرفيون", "Ustalar"],
  otvoreno: ["open", "geöffnet", "مفتوح", "açık"],

  // What AhiBizz is
  "Imenik djelatnosti koji je provjerio čovjek, a ne algoritam.": [
    "A business directory checked by a person, not an algorithm.",
    "Ein Branchenverzeichnis, das ein Mensch geprüft hat, kein Algorithmus.",
    "دليل أعمال راجعه إنسان لا خوارزمية.",
    "Algoritmanın değil, bir insanın kontrol ettiği işletme rehberi.",
  ],
  "Svaki nalog i svaka djelatnost prolaze ručni pregled prije objave. Vidiš ko stoji iza posla, kad radi i kako doći do njega.":
    [
      "Every account and every business is reviewed by hand before it is published. You see who is behind the business, when it is open and how to get there.",
      "Jedes Konto und jeder Betrieb wird vor der Veröffentlichung von Hand geprüft. Du siehst, wer hinter dem Geschäft steht, wann es geöffnet hat und wie du hinkommst.",
      "كل حساب وكل نشاط يُراجَع يدويًا قبل النشر. ترى من يقف وراء العمل، ومتى يعمل، وكيف تصل إليه.",
      "Her hesap ve her işletme yayınlanmadan önce elle incelenir. İşin arkasında kimin olduğunu, ne zaman açık olduğunu ve nasıl gidileceğini görürsün.",
    ],
  "Pretraga i mapa": ["Search and map", "Suche und Karte", "البحث والخريطة", "Arama ve harita"],
  "Traži po kategoriji, gradu ili imenu i vidi šta je otvoreno sada, na listi ili na mapi.": [
    "Search by category, town or name and see what is open now, in a list or on the map.",
    "Suche nach Kategorie, Stadt oder Namen und sieh, was jetzt geöffnet ist, als Liste oder auf der Karte.",
    "ابحث حسب الفئة أو المدينة أو الاسم، وشاهد ما هو مفتوح الآن في قائمة أو على الخريطة.",
    "Kategoriye, şehre veya ada göre ara; şu an açık olanları listede ya da haritada gör.",
  ],
  "Profil djelatnosti": [
    "Business profile",
    "Betriebsprofil",
    "ملف النشاط التجاري",
    "İşletme profili",
  ],
  "Radno vrijeme, fotografije, jelovnik i porijeklo mesa, uputstva do vrata i vlasnik iza posla.": [
    "Opening hours, photos, the menu and where the meat comes from, directions to the door and the owner behind the business.",
    "Öffnungszeiten, Fotos, Speisekarte und Herkunft des Fleisches, der Weg bis zur Tür und der Inhaber hinter dem Geschäft.",
    "ساعات العمل، والصور، وقائمة الطعام ومصدر اللحوم، والاتجاهات حتى الباب، وصاحب العمل.",
    "Çalışma saatleri, fotoğraflar, menü ve etin kaynağı, kapıya kadar yol tarifi ve işin arkasındaki sahip.",
  ],
  "Zakaži uslugu, rezerviši noćenje ili vozilo. Vlasnik potvrđuje, plaćaš kod djelatnosti.": [
    "Book a service, a night's stay or a vehicle. The owner confirms, and you pay at the business.",
    "Buche eine Leistung, eine Übernachtung oder ein Fahrzeug. Der Inhaber bestätigt, bezahlt wird vor Ort.",
    "احجز خدمة أو مبيتًا أو مركبة. يؤكد صاحب العمل الحجز، وتدفع لدى النشاط نفسه.",
    "Hizmet, konaklama veya araç ayırt. Sahibi onaylar, ödemeyi işletmede yaparsın.",
  ],
  "Piši djelatnosti direktno i dogovori sve bez dijeljenja broja telefona.": [
    "Write to the business directly and arrange everything without sharing your phone number.",
    "Schreib dem Betrieb direkt und kläre alles, ohne deine Telefonnummer weiterzugeben.",
    "راسل النشاط مباشرة ورتّب كل شيء دون مشاركة رقم هاتفك.",
    "İşletmeye doğrudan yaz, telefon numaranı paylaşmadan her şeyi ayarla.",
  ],
  "Kratki video iz djelatnosti: nova ponuda, prostor ili posao koji radiš.": [
    "Short video from the business: a new offer, the premises or the work you do.",
    "Kurze Videos aus dem Betrieb: ein neues Angebot, die Räume oder deine Arbeit.",
    "فيديو قصير من النشاط: عرض جديد، أو المكان، أو العمل الذي تقوم به.",
    "İşletmeden kısa video: yeni bir teklif, mekân ya da yaptığın iş.",
  ],
  "Ručna provjera": ["Checked by hand", "Prüfung von Hand", "مراجعة يدوية", "Elle inceleme"],
  "Nalozi se odobravaju ručno. Oznaka provjere i Halal oznaka ne kupuju se paketom.": [
    "Accounts are approved by hand. The verification badge and the Halal badge cannot be bought with a package.",
    "Konten werden von Hand freigegeben. Das Prüfzeichen und das Halal-Zeichen lassen sich nicht mit einem Paket kaufen.",
    "تُعتمَد الحسابات يدويًا. شارة التحقق وشارة الحلال لا تُشترى بباقة.",
    "Hesaplar elle onaylanır. Doğrulama rozeti ve Helal rozeti paketle satın alınmaz.",
  ],

  // For owners
  "Tvoja djelatnost na AhiBizzu u tri koraka.": [
    "Your business on AhiBizz in three steps.",
    "Dein Betrieb auf AhiBizz in drei Schritten.",
    "نشاطك التجاري على AhiBizz في ثلاث خطوات.",
    "İşletmen üç adımda AhiBizz'de.",
  ],
  "Emailom ili Google nalogom. Administracija ga pregleda i odobrava ručno.": [
    "With email or a Google account. Administration reviews and approves it by hand.",
    "Mit E-Mail oder Google-Konto. Die Verwaltung prüft es und gibt es von Hand frei.",
    "بالبريد الإلكتروني أو بحساب Google. تراجعه الإدارة وتعتمده يدويًا.",
    "E-posta veya Google hesabıyla. Yönetim hesabı inceler ve elle onaylar.",
  ],
  "Naziv, lokacija, fotografije i radno vrijeme. Prije objave je kratki pregled.": [
    "Name, location, photos and opening hours. A short review comes before publishing.",
    "Name, Standort, Fotos und Öffnungszeiten. Vor der Veröffentlichung gibt es eine kurze Prüfung.",
    "الاسم والموقع والصور وساعات العمل. تسبق النشرَ مراجعةٌ قصيرة.",
    "Ad, konum, fotoğraflar ve çalışma saatleri. Yayından önce kısa bir inceleme yapılır.",
  ],
  "Primaj upite": ["Receive enquiries", "Anfragen erhalten", "استقبل الطلبات", "Talepleri al"],
  "Poruke, termini i rezervacije stižu na jedno mjesto, s obavijesti na telefon.": [
    "Messages, appointments and bookings arrive in one place, with a notification on your phone.",
    "Nachrichten, Termine und Buchungen kommen an einem Ort an, mit Mitteilung aufs Handy.",
    "تصل الرسائل والمواعيد والحجوزات إلى مكان واحد، مع إشعار على هاتفك.",
    "Mesajlar, randevular ve rezervasyonlar tek bir yere gelir; telefonuna bildirim düşer.",
  ],

  // For sisters
  "Za sestre": ["For sisters", "Für Schwestern", "للأخوات", "Kız kardeşler için"],
  "Mjesto gdje sestre lako nađu jedna drugu.": [
    "A place where sisters easily find one another.",
    "Ein Ort, an dem Schwestern einander leicht finden.",
    "مكان تجد فيه الأخوات بعضهن بسهولة.",
    "Kız kardeşlerin birbirini kolayca bulduğu yer.",
  ],
  "Za sestre koje traže uslugu i za sestre koje vode posao. Posebne pogodnosti uključujemo redom.":
    [
      "For sisters looking for a service and for sisters who run a business. We are switching on the special features one by one.",
      "Für Schwestern, die eine Leistung suchen, und für Schwestern, die ein Geschäft führen. Die besonderen Funktionen schalten wir nach und nach frei.",
      "للأخوات الباحثات عن خدمة وللأخوات اللواتي يُدِرن عملًا. نفعّل المزايا الخاصة واحدة تلو الأخرى.",
      "Hizmet arayan ve iş yürüten kız kardeşler için. Özel olanakları sırayla açıyoruz.",
    ],
  "Djelatnosti koje vode sestre": [
    "Businesses run by sisters",
    "Betriebe, die Schwestern führen",
    "أنشطة تجارية تديرها الأخوات",
    "Kız kardeşlerin yürüttüğü işletmeler",
  ],
  "Posebna oznaka na profilu i filter u pretrazi, da ih nađeš u jednom koraku.": [
    "A special mark on the profile and a filter in search, so you find them in one step.",
    "Ein eigenes Zeichen im Profil und ein Filter in der Suche, damit du sie in einem Schritt findest.",
    "علامة خاصة على الملف وفلتر في البحث، لتجديها في خطوة واحدة.",
    "Profilde özel bir işaret ve aramada bir filtre; tek adımda bulursun.",
  ],
  "Termini kod žena, za žene": [
    "Appointments with women, for women",
    "Termine bei Frauen, für Frauen",
    "مواعيد لدى النساء، للنساء",
    "Kadınlardan kadınlara randevu",
  ],
  "Saloni, studiji i usluge sa ženskim osobljem jasno su označeni prije nego zakažeš.": [
    "Salons, studios and services with female staff are clearly marked before you book.",
    "Salons, Studios und Leistungen mit weiblichem Personal sind klar gekennzeichnet, bevor du buchst.",
    "الصالونات والاستوديوهات والخدمات ذات الطاقم النسائي موضَّحة بوضوح قبل أن تحجزي.",
    "Kadın personelli salonlar, stüdyolar ve hizmetler randevu almadan önce açıkça belirtilir.",
  ],
  "Ti biraš ko ti piše": [
    "You choose who writes to you",
    "Du bestimmst, wer dir schreibt",
    "أنتِ تختارين من يراسلك",
    "Sana kimin yazacağını sen seçersin",
  ],
  "Poruke primaš samo od onih kojima dozvoliš. Blokiranje je jedan dodir.": [
    "You receive messages only from those you allow. Blocking takes one tap.",
    "Du erhältst Nachrichten nur von denen, die du zulässt. Blockieren geht mit einem Tipp.",
    "تصلك الرسائل فقط ممن تسمحين لهم. والحظر بلمسة واحدة.",
    "Yalnızca izin verdiklerinden mesaj alırsın. Engellemek tek dokunuş.",
  ],
  "Nalog je isti za sve. Pogodnosti za sestre biraš u postavkama.": [
    "The account is the same for everyone. You choose the features for sisters in settings.",
    "Das Konto ist für alle gleich. Die Funktionen für Schwestern wählst du in den Einstellungen.",
    "الحساب واحد للجميع. تختارين مزايا الأخوات من الإعدادات.",
    "Hesap herkes için aynıdır. Kız kardeşlere özel olanakları ayarlardan seçersin.",
  ],

  // Packages
  "Jedan paket za sve tvoje djelatnosti.": [
    "One package for all your businesses.",
    "Ein Paket für alle deine Betriebe.",
    "باقة واحدة لكل أنشطتك التجارية.",
    "Tüm işletmelerin için tek paket.",
  ],
  "Naplata još nije uključena. Paket ti do tada uključuje administracija.": [
    "Charging is not switched on yet. Until then, administration sets your package.",
    "Die Abrechnung ist noch nicht eingeschaltet. Bis dahin schaltet die Verwaltung dein Paket frei.",
    "لم يُفعَّل الدفع بعد. وحتى ذلك الحين تفعّل الإدارة باقتك.",
    "Ücretlendirme henüz açık değil. O zamana kadar paketini yönetim tanımlar.",
  ],
  "{amount} KM": ["{amount} KM", "{amount} KM", "{amount} KM", "{amount} KM"],
  mjesečno: ["a month", "pro Monat", "شهريًا", "aylık"],
  "Prvih {count} mjeseci besplatno": [
    "First {count} months free",
    "Die ersten {count} Monate kostenlos",
    "أول {count} شهرًا مجانًا",
    "İlk {count} ay ücretsiz",
  ],
  "Najčešći izbor": ["Most popular", "Am häufigsten gewählt", "الأكثر اختيارًا", "En çok seçilen"],
  "Do {count} djelatnosti": [
    "Up to {count} businesses",
    "Bis zu {count} Betriebe",
    "حتى {count} أنشطة تجارية",
    "{count} işletmeye kadar",
  ],
  "{count} reel sedmično": [
    "{count} {count|reel|reels} a week",
    "{count} {count|Reel|Reels} pro Woche",
    "{count} ريلز أسبوعيًا",
    "Haftada {count} reel",
  ],
  "{count} reelsa sedmično": [
    "{count} {count|reel|reels} a week",
    "{count} {count|Reel|Reels} pro Woche",
    "{count} ريلز أسبوعيًا",
    "Haftada {count} reel",
  ],
  "{count} reelova sedmično": [
    "{count} {count|reel|reels} a week",
    "{count} {count|Reel|Reels} pro Woche",
    "{count} ريلز أسبوعيًا",
    "Haftada {count} reel",
  ],
  "{count} reel dnevno": [
    "{count} {count|reel|reels} a day",
    "{count} {count|Reel|Reels} pro Tag",
    "{count} ريلز يوميًا",
    "Günde {count} reel",
  ],
  "{count} reelsa dnevno": [
    "{count} {count|reel|reels} a day",
    "{count} {count|Reel|Reels} pro Tag",
    "{count} ريلز يوميًا",
    "Günde {count} reel",
  ],
  "{count} reelova dnevno": [
    "{count} {count|reel|reels} a day",
    "{count} {count|Reel|Reels} pro Tag",
    "{count} ريلز يوميًا",
    "Günde {count} reel",
  ],
  "Poruke, termini i rezervacije": [
    "Messages, appointments and bookings",
    "Nachrichten, Termine und Buchungen",
    "الرسائل والمواعيد والحجوزات",
    "Mesajlar, randevular ve rezervasyonlar",
  ],
  "Odaberi {name}": ["Choose {name}", "{name} wählen", "اختر {name}", "{name} seç"],
  "Cijene su u konvertibilnim markama (KM), mjesečno. Paket ne daje oznaku provjere ni Halal oznaku.":
    [
      "Prices are in convertible marks (KM), per month. A package gives neither the verification badge nor the Halal badge.",
      "Die Preise sind in Konvertiblen Mark (KM), pro Monat. Ein Paket gibt weder das Prüfzeichen noch das Halal-Zeichen.",
      "الأسعار بالمارك القابل للتحويل (KM) شهريًا. الباقة لا تمنح شارة التحقق ولا شارة الحلال.",
      "Fiyatlar konvertibl mark (KM) cinsinden ve aylıktır. Paket ne doğrulama rozeti ne de Helal rozeti verir.",
    ],

  // Questions
  "Često pitate": ["Frequently asked", "Häufige Fragen", "أسئلة متكررة", "Sık sorulanlar"],
  "Nisi našao odgovor? Piši nam preko kontakt forme.": [
    "Didn't find an answer? Write to us through the contact form.",
    "Keine Antwort gefunden? Schreib uns über das Kontaktformular.",
    "لم تجد الجواب؟ راسلنا عبر نموذج التواصل.",
    "Cevabı bulamadın mı? İletişim formundan bize yaz.",
  ],
  "Ko odobrava naloge?": [
    "Who approves accounts?",
    "Wer gibt Konten frei?",
    "من يعتمد الحسابات؟",
    "Hesapları kim onaylar?",
  ],
  "Svaki nalog i svaku djelatnost pregleda čovjek iz administracije prije objave. Tako se zna ko stoji iza svakog profila.":
    [
      "A person from administration reviews every account and every business before it is published. That way it is known who is behind each profile.",
      "Jedes Konto und jeden Betrieb prüft ein Mensch aus der Verwaltung vor der Veröffentlichung. So ist klar, wer hinter jedem Profil steht.",
      "يراجع شخص من الإدارة كل حساب وكل نشاط قبل النشر. وهكذا يُعرَف من يقف وراء كل ملف.",
      "Her hesabı ve her işletmeyi yayından önce yönetimden bir kişi inceler. Böylece her profilin arkasında kimin olduğu bilinir.",
    ],
  "Gdje plaćam paket?": [
    "Where do I pay for a package?",
    "Wo bezahle ich das Paket?",
    "أين أدفع ثمن الباقة؟",
    "Paketi nerede öderim?",
  ],
  "Da li paket daje oznaku provjere ili Halal oznaku?": [
    "Does a package give the verification badge or the Halal badge?",
    "Gibt ein Paket das Prüfzeichen oder das Halal-Zeichen?",
    "هل تمنح الباقة شارة التحقق أو شارة الحلال؟",
    "Paket doğrulama rozeti veya Helal rozeti verir mi?",
  ],
  "Ne. Te oznake dobija se samo nakon posebne provjere, bez obzira na paket.": [
    "No. Those badges are given only after a separate check, whatever the package.",
    "Nein. Diese Zeichen gibt es nur nach einer eigenen Prüfung, unabhängig vom Paket.",
    "لا. تُمنَح هاتان الشارتان فقط بعد تحقق خاص، أيًّا كانت الباقة.",
    "Hayır. Bu rozetler paketten bağımsız olarak yalnızca ayrı bir incelemeden sonra verilir.",
  ],
  "Kad stiže aplikacija za telefon?": [
    "When is the phone app coming?",
    "Wann kommt die App fürs Handy?",
    "متى يصل تطبيق الهاتف؟",
    "Telefon uygulaması ne zaman geliyor?",
  ],
  "Radimo na aplikaciji za Android i iPhone. Do tada AhiBizz radi u pregledniku na telefonu i računaru.":
    [
      "We are working on the app for Android and iPhone. Until then AhiBizz works in the browser on your phone and computer.",
      "Wir arbeiten an der App für Android und iPhone. Bis dahin läuft AhiBizz im Browser auf Handy und Computer.",
      "نعمل على تطبيق أندرويد وآيفون. وحتى ذلك الحين يعمل AhiBizz في المتصفح على الهاتف والحاسوب.",
      "Android ve iPhone uygulaması üzerinde çalışıyoruz. O zamana kadar AhiBizz telefonda ve bilgisayarda tarayıcıda çalışır.",
    ],
  "Radimo na aplikaciji za Android i iPhone. Stiže nakon što otvorimo web.": [
    "We are working on the app for Android and iPhone. It comes after we open the website.",
    "Wir arbeiten an der App für Android und iPhone. Sie kommt, nachdem wir die Website geöffnet haben.",
    "نعمل على تطبيق أندرويد وآيفون. سيصل بعد افتتاح الموقع.",
    "Android ve iPhone uygulaması üzerinde çalışıyoruz. Web sitesini açtıktan sonra gelecek.",
  ],

  // Closing call
  "Spreman? Uđi u AhiBizz.": [
    "Ready? Enter AhiBizz.",
    "Bereit? Öffne AhiBizz.",
    "جاهز؟ ادخل إلى AhiBizz.",
    "Hazır mısın? AhiBizz'e gir.",
  ],
  "Pretraga je otvorena svima. Za objavu djelatnosti treba nalog.": [
    "Search is open to everyone. To list a business you need an account.",
    "Die Suche steht allen offen. Um einen Betrieb zu veröffentlichen, brauchst du ein Konto.",
    "البحث مفتوح للجميع. ولنشر نشاط تحتاج إلى حساب.",
    "Arama herkese açık. İşletme yayınlamak için hesap gerekir.",
  ],

  // AHI ekosistem
  "Više dijelova, jedan nalog. AhiBizz radi danas, ostalo dodajemo redom.": [
    "Several parts, one account. AhiBizz works today; we are adding the rest one by one.",
    "Mehrere Teile, ein Konto. AhiBizz läuft heute, den Rest ergänzen wir nach und nach.",
    "أجزاء عدة وحساب واحد. AhiBizz يعمل اليوم، والبقية نضيفها تباعًا.",
    "Birçok parça, tek hesap. AhiBizz bugün çalışıyor, kalanını sırayla ekliyoruz.",
  ],
  "Više dijelova, jedan nalog. AhiBizz otvaramo uskoro, ostalo dodajemo redom.": [
    "Several parts, one account. AhiBizz opens soon; we are adding the rest one by one.",
    "Mehrere Teile, ein Konto. AhiBizz öffnen wir bald, den Rest ergänzen wir nach und nach.",
    "أجزاء عدة وحساب واحد. نفتتح AhiBizz قريبًا، والبقية نضيفها تباعًا.",
    "Birçok parça, tek hesap. AhiBizz'i yakında açıyoruz, kalanını sırayla ekliyoruz.",
  ],
  "Saznaj više o AHI zajednici": [
    "Learn more about the AHI community",
    "Mehr über die AHI-Gemeinschaft",
    "اعرف المزيد عن مجتمع AHI",
    "AHI topluluğu hakkında daha fazlası",
  ],
  Dijelovi: ["Parts", "Teile", "الأجزاء", "Parçalar"],
  "Šta sve čini AHI": [
    "What AHI is made of",
    "Woraus AHI besteht",
    "ممَّ تتكوّن AHI",
    "AHI nelerden oluşur",
  ],
  "Svaki dio rješava jednu stvar. Svi se otvaraju istim nalogom.": [
    "Each part does one thing. One account opens them all.",
    "Jeder Teil löst eine Aufgabe. Alle öffnest du mit demselben Konto.",
    "كل جزء يؤدي مهمة واحدة. وكلها تُفتح بالحساب نفسه.",
    "Her parça tek bir işi çözer. Hepsi aynı hesapla açılır.",
  ],
  Radi: ["Live", "Läuft", "يعمل", "Çalışıyor"],
  "Imenik provjerenih djelatnosti, s porukama, terminima, rezervacijama i reelsima. Ovdje nastaje nalog.":
    [
      "A directory of checked businesses, with messages, appointments, bookings and reels. This is where your account is made.",
      "Ein Verzeichnis geprüfter Betriebe, mit Nachrichten, Terminen, Buchungen und Reels. Hier entsteht dein Konto.",
      "دليل لأنشطة تمت مراجعتها، مع الرسائل والمواعيد والحجوزات والريلز. هنا يُنشأ الحساب.",
      "Kontrol edilmiş işletmelerin rehberi; mesajlar, randevular, rezervasyonlar ve reels ile. Hesap burada oluşur.",
    ],
  "Pogledaj AhiBizz": ["See AhiBizz", "AhiBizz ansehen", "شاهد AhiBizz", "AhiBizz'e bak"],
  "Prostor za članove AhiBizza. Tu ćemo pokretati zajedničke projekte.": [
    "A space for AhiBizz members. This is where we will start projects together.",
    "Ein Raum für die Mitglieder von AhiBizz. Hier starten wir gemeinsame Projekte.",
    "مساحة لأعضاء AhiBizz. هنا سنطلق مشاريع مشتركة.",
    "AhiBizz üyeleri için bir alan. Ortak projeleri burada başlatacağız.",
  ],
  "Ahi Credits": ["Ahi Credits", "Ahi Credits", "Ahi Credits", "Ahi Credits"],
  "Bodovi za održan termin zakazan u aplikaciji. Nisu novac: ne mogu se kupiti, isplatiti ni prenijeti.":
    [
      "Points for a kept appointment that was booked in the app. They are not money: they cannot be bought, paid out or transferred.",
      "Punkte für einen wahrgenommenen Termin, der in der App gebucht wurde. Sie sind kein Geld: Man kann sie weder kaufen noch auszahlen noch übertragen.",
      "نقاط عن موعد تم فعلًا وكان محجوزًا في التطبيق. ليست مالًا: لا تُشترى ولا تُصرف ولا تُحوَّل.",
      "Uygulamadan alınıp gerçekleşen randevu için puanlar. Para değildir: satın alınamaz, nakde çevrilemez, devredilemez.",
    ],
  "Ahi bot": ["Ahi bot", "Ahi Bot", "Ahi bot", "Ahi bot"],
  "Pomoćnik koji odgovara na pitanja o aplikaciji i pomaže da brže nađeš šta tražiš.": [
    "An assistant that answers questions about the app and helps you find what you need faster.",
    "Ein Assistent, der Fragen zur App beantwortet und dir hilft, schneller zu finden, was du suchst.",
    "مساعد يجيب عن الأسئلة حول التطبيق ويساعدك على إيجاد ما تبحث عنه أسرع.",
    "Uygulamayla ilgili soruları yanıtlayan ve aradığını daha hızlı bulmana yardım eden bir asistan.",
  ],
  "Detalje objavljujemo kad budu spremni.": [
    "We will publish the details when they are ready.",
    "Einzelheiten veröffentlichen wir, sobald sie fertig sind.",
    "ننشر التفاصيل حين تصبح جاهزة.",
    "Ayrıntıları hazır olduklarında yayınlayacağız.",
  ],
  "Sve počinje nalogom na AhiBizzu.": [
    "It all starts with an AhiBizz account.",
    "Alles beginnt mit einem Konto bei AhiBizz.",
    "كل شيء يبدأ بحساب على AhiBizz.",
    "Her şey bir AhiBizz hesabıyla başlar.",
  ],
  "Isti nalog vrijedi u pregledniku i u aplikaciji na telefonu.": [
    "The same account works in the browser and in the app on your phone.",
    "Dasselbe Konto gilt im Browser und in der App auf dem Handy.",
    "الحساب نفسه يعمل في المتصفح وفي التطبيق على الهاتف.",
    "Aynı hesap tarayıcıda da telefondaki uygulamada da geçerlidir.",
  ],

  // AHI zajednica
  "Mjesto gdje članovi AhiBizza pokreću stvari zajedno. Otvaramo je kad bude spremna.": [
    "A place where AhiBizz members start things together. We will open it when it is ready.",
    "Ein Ort, an dem die Mitglieder von AhiBizz gemeinsam etwas bewegen. Wir öffnen ihn, sobald er fertig ist.",
    "مكان يطلق فيه أعضاء AhiBizz أعمالهم معًا. نفتحه حين يصبح جاهزًا.",
    "AhiBizz üyelerinin işleri birlikte başlattığı yer. Hazır olduğunda açacağız.",
  ],
  "Saznaj više o AHI ekosistemu": [
    "Learn more about the AHI ecosystem",
    "Mehr über das AHI-Ökosystem",
    "اعرف المزيد عن منظومة AHI",
    "AHI ekosistemi hakkında daha fazlası",
  ],
  "Šta će biti ovdje": [
    "What will be here",
    "Was es hier geben wird",
    "ماذا سيكون هنا",
    "Burada neler olacak",
  ],
  "Projekti, članovi i objave na jednom mjestu.": [
    "Projects, members and announcements in one place.",
    "Projekte, Mitglieder und Neuigkeiten an einem Ort.",
    "المشاريع والأعضاء والإعلانات في مكان واحد.",
    "Projeler, üyeler ve duyurular tek bir yerde.",
  ],
  Projekti: ["Projects", "Projekte", "المشاريع", "Projeler"],
  "Ono što pokrećemo zajedno, s jasnim opisom i stanjem svakog projekta.": [
    "What we start together, with a clear description and the state of each project.",
    "Was wir gemeinsam starten, mit klarer Beschreibung und dem Stand jedes Projekts.",
    "ما نطلقه معًا، مع وصف واضح وحالة كل مشروع.",
    "Birlikte başlattıklarımız; her projenin açık tanımı ve durumu ile.",
  ],
  Članovi: ["Members", "Mitglieder", "الأعضاء", "Üyeler"],
  "Ljudi i vlasnici djelatnosti koji su već na AhiBizzu.": [
    "People and business owners who are already on AhiBizz.",
    "Menschen und Inhaber von Betrieben, die schon bei AhiBizz sind.",
    "أشخاص وأصحاب أنشطة موجودون بالفعل على AhiBizz.",
    "Zaten AhiBizz'de olan insanlar ve işletme sahipleri.",
  ],
  Objave: ["Announcements", "Neuigkeiten", "الإعلانات", "Duyurular"],
  "Šta je novo u mreži i šta dolazi sljedeće.": [
    "What is new in the network and what comes next.",
    "Was es Neues im Netzwerk gibt und was als Nächstes kommt.",
    "ما الجديد في الشبكة وما الذي سيأتي بعده.",
    "Ağda neler yeni ve sırada ne var.",
  ],
  "Javimo ti kad krene.": [
    "We will let you know when it starts.",
    "Wir sagen dir Bescheid, wenn es losgeht.",
    "نخبرك حين تنطلق.",
    "Başladığında sana haber veririz.",
  ],
  "Za zajednicu treba nalog na AhiBizzu. Ko ga ima, dobije obavijest prvi.": [
    "The community needs an AhiBizz account. Those who have one are told first.",
    "Für die Gemeinschaft brauchst du ein Konto bei AhiBizz. Wer eines hat, erfährt es zuerst.",
    "المجتمع يتطلب حسابًا على AhiBizz. ومن يملكه يصله الإشعار أولًا.",
    "Topluluk için AhiBizz hesabı gerekir. Hesabı olan ilk haberdar olur.",
  ],
  "Imam nalog": ["I have an account", "Ich habe ein Konto", "لديّ حساب", "Hesabım var"],
};
