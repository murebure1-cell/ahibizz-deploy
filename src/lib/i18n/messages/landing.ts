import type { Messages } from "./types";

// The landing page a guest sees at "/", the pages "AHI ekosistem" and "AHI zajednica" beside it,
// and their own header and footer.
export const landing: Messages = {
  // Header and menu
  "Šta je AhiBizz": ["What is AhiBizz", "Was ist AhiBizz", "ما هو AhiBizz", "AhiBizz nedir"],
  "Za vlasnike": ["For owners", "Für Inhaber", "لأصحاب الأعمال", "Sahipler için"],
  Članarine: ["Memberships", "Mitgliedschaften", "العضويات", "Üyelikler"],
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
  "Bosna i Hercegovina i dijaspora": [
    "Bosnia and Herzegovina and the diaspora",
    "Bosnien und Herzegowina und die Diaspora",
    "البوسنة والهرسك والمهجر",
    "Bosna Hersek ve diaspora",
  ],
  "Članarina se odmah vidi i u aplikaciji.": [
    "Your membership shows in the app right away too.",
    "Die Mitgliedschaft ist sofort auch in der App zu sehen.",
    "تظهر العضوية فورًا في التطبيق أيضًا.",
    "Üyelik uygulamada da hemen görünür.",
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

  // The sign-up loop in the heading's phone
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
  "Profil djelatnosti": [
    "Business profile",
    "Betriebsprofil",
    "ملف النشاط التجاري",
    "İşletme profili",
  ],

  // For sisters
  "Za sestre": ["For sisters", "Für Schwestern", "للأخوات", "Kız kardeşler için"],

  // Packages
  "Jedna članarina za sve tvoje djelatnosti.": [
    "One membership for all your businesses.",
    "Eine Mitgliedschaft für alle deine Betriebe.",
    "عضوية واحدة لكل أنشطتك التجارية.",
    "Tüm işletmelerin için tek üyelik.",
  ],
  "Naplata još nije uključena. Članarinu ti do tada uključuje administracija.": [
    "Charging is not switched on yet. Until then, administration sets your membership.",
    "Die Abrechnung ist noch nicht eingeschaltet. Bis dahin schaltet die Verwaltung deine Mitgliedschaft frei.",
    "لم يُفعَّل الدفع بعد. وحتى ذلك الحين تفعّل الإدارة عضويتك.",
    "Ücretlendirme henüz açık değil. O zamana kadar üyeliğini yönetim tanımlar.",
  ],
  "{amount} KM": ["{amount} KM", "{amount} KM", "{amount} KM", "{amount} KM"],
  mjesečno: ["a month", "pro Monat", "شهريًا", "aylık"],
  "Prvih {count} mjeseci besplatno, zatim {price}": [
    "First {count} months free, then {price}",
    "Die ersten {count} Monate kostenlos, danach {price}",
    "أول {count} شهرًا مجانًا، ثم {price}",
    "İlk {count} ay ücretsiz, sonra {price}",
  ],
  "{count} soba ili vozilo po djelatnosti": [
    "{count} room or vehicle per business",
    "{count} Zimmer oder Fahrzeug pro Betrieb",
    "{count} غرفة أو مركبة لكل نشاط",
    "İşletme başına {count} oda veya araç",
  ],
  "Do {count} sobe ili vozila po djelatnosti": [
    "Up to {count} rooms or vehicles per business",
    "Bis zu {count} Zimmer oder Fahrzeuge pro Betrieb",
    "حتى {count} غرف أو مركبات لكل نشاط",
    "İşletme başına {count} oda veya araca kadar",
  ],
  "Sobe i vozila bez ograničenja": [
    "Unlimited rooms and vehicles",
    "Zimmer und Fahrzeuge ohne Begrenzung",
    "غرف ومركبات بلا حدود",
    "Sınırsız oda ve araç",
  ],
  "Za veće poslovanje": [
    "For larger businesses",
    "Für größere Betriebe",
    "للأعمال الأكبر",
    "Daha büyük işletmeler için",
  ],
  "Po dogovoru": ["By agreement", "Nach Vereinbarung", "بالاتفاق", "Anlaşmaya göre"],
  "Javi nam se": ["Get in touch", "Schreib uns", "تواصل معنا", "Bize yaz"],
  "Sve iz Businessa, plus:": [
    "Everything in Business, plus:",
    "Alles aus Business, dazu:",
    "كل ما في Business، بالإضافة إلى:",
    "Business'taki her şey, artı:",
  ],
  "Djelatnosti bez ograničenja": [
    "Unlimited businesses",
    "Betriebe ohne Begrenzung",
    "أنشطة تجارية بلا حدود",
    "Sınırsız işletme",
  ],
  "Napredna analitika: konkurencija u gradu, mjesečni izvještaj i izvoz": [
    "Advanced analytics: competition in your city, a monthly report and export",
    "Erweiterte Analysen: Konkurrenz in der Stadt, Monatsbericht und Export",
    "تحليلات متقدمة: المنافسة في المدينة وتقرير شهري وتصدير",
    "Gelişmiş analiz: şehirdeki rekabet, aylık rapor ve dışa aktarma",
  ],
  "Poseban okvir profilne slike": [
    "A special profile picture frame",
    "Ein besonderer Rahmen für das Profilbild",
    "إطار خاص لصورة الملف الشخصي",
    "Profil fotoğrafı için özel çerçeve",
  ],
  "Profesionalno snimanje fotografija i videa za reels, npr. jednom mjesečno": [
    "Professional photo and video shoots for reels, e.g. once a month",
    "Professionelle Foto- und Videoaufnahmen für Reels, z. B. einmal im Monat",
    "تصوير احترافي للصور والفيديو للريلز، مثلًا مرة في الشهر",
    "Reels için profesyonel fotoğraf ve video çekimi, örneğin ayda bir",
  ],
  "Lični savjetnik i prioritetna podrška": [
    "A personal adviser and priority support",
    "Persönliche Beratung und bevorzugter Support",
    "مستشار شخصي ودعم ذو أولوية",
    "Kişisel danışman ve öncelikli destek",
  ],
  "Okvir je ukras profila, nije oznaka provjere.": [
    "The frame decorates the profile; it is not a verification mark.",
    "Der Rahmen schmückt das Profil, er ist kein Prüfzeichen.",
    "الإطار زينة للملف وليس علامة تحقق.",
    "Çerçeve profili süsler, doğrulama işareti değildir.",
  ],
  Preporučujemo: ["Recommended", "Empfohlen", "نوصي به", "Önerilen"],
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
  "Gdje plaćam članarinu?": [
    "Where do I pay the membership fee?",
    "Wo bezahle ich die Mitgliedschaft?",
    "أين أدفع رسوم العضوية؟",
    "Üyelik ücretini nerede öderim?",
  ],
  "Da li članarina daje oznaku provjere ili Halal oznaku?": [
    "Does a membership give the verification badge or the Halal badge?",
    "Gibt eine Mitgliedschaft das Prüfzeichen oder das Halal-Zeichen?",
    "هل تمنح العضوية شارة التحقق أو شارة الحلال؟",
    "Üyelik doğrulama rozeti veya Helal rozeti verir mi?",
  ],
  "Kad stiže aplikacija za telefon?": [
    "When is the phone app coming?",
    "Wann kommt die App fürs Handy?",
    "متى يصل تطبيق الهاتف؟",
    "Telefon uygulaması ne zaman geliyor?",
  ],
  "Radimo na aplikacijama za Play Store i App Store. Do tada instaliraj AhiBizz iz preglednika: radi kao aplikacija, s početnog ekrana telefona ili računara.":
    [
      "We are working on the apps for the Play Store and the App Store. Until then, install AhiBizz from the browser: it works like an app, from the home screen of your phone or computer.",
      "Wir arbeiten an den Apps für den Play Store und den App Store. Bis dahin installiere AhiBizz aus dem Browser: Es funktioniert wie eine App, vom Startbildschirm deines Handys oder Computers.",
      "نعمل على التطبيقين لمتجر Play ومتجر App Store. وحتى ذلك الحين ثبّت AhiBizz من المتصفح: يعمل كتطبيق من الشاشة الرئيسية لهاتفك أو حاسوبك.",
      "Play Store ve App Store uygulamaları üzerinde çalışıyoruz. O zamana kadar AhiBizz'i tarayıcıdan yükle: telefonunun veya bilgisayarının ana ekranından bir uygulama gibi çalışır.",
    ],
  "Radimo na aplikacijama za Play Store i App Store. Već sada možeš instalirati AhiBizz iz preglednika; kad otvorimo, radi kao aplikacija s početnog ekrana.":
    [
      "We are working on the apps for the Play Store and the App Store. You can already install AhiBizz from the browser; once we open, it works like an app from your home screen.",
      "Wir arbeiten an den Apps für den Play Store und den App Store. Du kannst AhiBizz schon jetzt aus dem Browser installieren; sobald wir öffnen, funktioniert es wie eine App vom Startbildschirm.",
      "نعمل على التطبيقين لمتجر Play ومتجر App Store. يمكنك تثبيت AhiBizz من المتصفح الآن؛ وعندما نفتح يعمل كتطبيق من الشاشة الرئيسية.",
      "Play Store ve App Store uygulamaları üzerinde çalışıyoruz. AhiBizz'i şimdiden tarayıcıdan yükleyebilirsin; açtığımızda ana ekrandan bir uygulama gibi çalışır.",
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

  // Ahi bot (Uskoro), between "Za sestre" and the packages
  "Ne znaš napisati biznis plan? Ahi bot ti pomaže.": [
    "Don't know how to write a business plan? Ahi bot helps you.",
    "Du weißt nicht, wie man einen Businessplan schreibt? Ahi Bot hilft dir.",
    "لا تعرف كيف تكتب خطة عمل؟ Ahi bot يساعدك.",
    "İş planı yazmayı bilmiyor musun? Ahi bot sana yardım eder.",
  ],
  "Imaš ideju, a ne znaš odakle početi. Ahi bot postavlja pitanja i pravi okvirne proračune umjesto tebe.":
    [
      "You have an idea but don't know where to start. Ahi bot asks the questions and makes rough calculations for you.",
      "Du hast eine Idee, weißt aber nicht, wo du anfangen sollst. Ahi Bot stellt die Fragen und macht für dich grobe Berechnungen.",
      "لديك فكرة ولا تعرف من أين تبدأ. يطرح Ahi bot الأسئلة ويُعدّ لك حسابات تقريبية.",
      "Bir fikrin var ama nereden başlayacağını bilmiyorsun. Ahi bot soruları sorar ve senin yerine yaklaşık hesaplar yapar.",
    ],
  "Opišeš ideju svojim riječima": [
    "You describe the idea in your own words",
    "Du beschreibst die Idee mit deinen eigenen Worten",
    "تصف فكرتك بكلماتك",
    "Fikrini kendi sözlerinle anlatırsın",
  ],
  "Šta želiš raditi, gdje i s čim počinješ. Ne treba ti stručni jezik.": [
    "What you want to do, where, and what you start with. No jargon needed.",
    "Was du machen willst, wo und womit du anfängst. Fachsprache brauchst du nicht.",
    "ماذا تريد أن تعمل، وأين، وبماذا تبدأ. لا تحتاج إلى لغة متخصصة.",
    "Ne yapmak istediğin, nerede ve neyle başladığın. Uzman diline gerek yok.",
  ],
  "Ahi bot pita šta fali i analizira lokaciju": [
    "Ahi bot asks what is missing and analyses the location",
    "Ahi Bot fragt, was fehlt, und analysiert den Standort",
    "يسأل Ahi bot عمّا ينقص ويحلّل الموقع",
    "Ahi bot eksik olanı sorar ve konumu analiz eder",
  ],
  "Konkurencija u blizini iz AhiBizza, prolaznost, kirija i dozvole koje trebaš.": [
    "Nearby competition from AhiBizz, foot traffic, rent and the permits you need.",
    "Konkurrenz in der Nähe aus AhiBizz, Laufkundschaft, Miete und die Genehmigungen, die du brauchst.",
    "المنافسة القريبة من AhiBizz، وحركة المارّة، والإيجار، والتصاريح التي تحتاجها.",
    "AhiBizz'den yakındaki rakipler, yaya trafiği, kira ve gereken izinler.",
  ],
  "Biznis plan · mala pekara": [
    "Business plan · small bakery",
    "Businessplan · kleine Bäckerei",
    "خطة عمل · مخبز صغير",
    "İş planı · küçük fırın",
  ],
  "Opiši ideju svojim riječima.": [
    "Describe your idea in your own words.",
    "Beschreibe deine Idee mit deinen eigenen Worten.",
    "صِف فكرتك بكلماتك.",
    "Fikrini kendi sözlerinle anlat.",
  ],
  "Želim otvoriti malu pekaru u Zenici.": [
    "I want to open a small bakery in Zenica.",
    "Ich möchte eine kleine Bäckerei in Zenica eröffnen.",
    "أريد أن أفتح مخبزًا صغيرًا في زينيتسا.",
    "Zenica'da küçük bir fırın açmak istiyorum.",
  ],
  "U krugu od 500 m su 3 pekare. Koliko imaš ušteđevine?": [
    "There are 3 bakeries within 500 m. How much have you saved?",
    "Im Umkreis von 500 m gibt es 3 Bäckereien. Wie viel hast du gespart?",
    "يوجد 3 مخابز في دائرة 500 م. كم لديك من المدّخرات؟",
    "500 m içinde 3 fırın var. Ne kadar birikimin var?",
  ],
  "Oko 13.300 KM.": [
    "About 13,300 KM.",
    "Etwa 13.300 KM.",
    "نحو 13.300 مارك.",
    "Yaklaşık 13.300 KM.",
  ],
  "Ukupno za početak": [
    "Total to start",
    "Insgesamt für den Start",
    "المجموع للبداية",
    "Başlangıç için toplam",
  ],
  procjena: ["estimate", "Schätzung", "تقدير", "tahmin"],
  "Tvoja sredstva": ["Your own funds", "Deine Mittel", "أموالك", "Kendi paran"],
  "Napomena o procjeni": [
    "A note on the estimate",
    "Hinweis zur Schätzung",
    "ملاحظة حول التقدير",
    "Tahmin hakkında not",
  ],
  "Ovo je samo procjena, izračunata na osnovu podneblja i trenutnih cijena. Svaki uspjeh je od Allaha.":
    [
      "This is only an estimate, based on the local conditions and current prices. Every success is from Allah.",
      "Das ist nur eine Schätzung, berechnet nach den örtlichen Gegebenheiten und den aktuellen Preisen. Jeder Erfolg kommt von Allah.",
      "هذا مجرد تقدير، محسوب على أساس ظروف المنطقة والأسعار الحالية. وكل توفيق من الله.",
      "Bu yalnızca bir tahmindir; yörenin koşullarına ve güncel fiyatlara göre hesaplanmıştır. Her başarı Allah'tandır.",
    ],
  "Proračuni su okvirni i mijenjaju se s cijenama.": [
    "The calculations are approximate and change with prices.",
    "Die Berechnungen sind grob und ändern sich mit den Preisen.",
    "الحسابات تقريبية وتتغيّر مع الأسعار.",
    "Hesaplar yaklaşıktır ve fiyatlarla değişir.",
  ],

  // "Zašto AhiBizz": the slogan
  "Pronađimo jedne druge,": [
    "Let us find one another,",
    "Lasst uns einander finden,",
    "لنجدْ بعضنا بعضًا،",
    "Birbirimizi bulalım,",
  ],
  "jačajmo jedne druge.": [
    "let us strengthen one another.",
    "lasst uns einander stärken.",
    "ولنقوِّ بعضنا بعضًا.",
    "birbirimizi güçlendirelim.",
  ],

  // The install card and the sign-up demo in the heading's phone (2026-11-30)
  "Naplata još nije uključena. Članarinu ti do tada uključuje administracija, a odmah se vidi i u aplikaciji na telefonu, na istom nalogu.":
    [
      "Charging is not switched on yet. Until then, administration sets your membership, and it shows right away in the phone app too, on the same account.",
      "Die Abrechnung ist noch nicht eingeschaltet. Bis dahin schaltet die Verwaltung deine Mitgliedschaft frei, und sie ist sofort auch in der App auf dem Handy zu sehen, im selben Konto.",
      "لم يُفعَّل الدفع بعد. وحتى ذلك الحين تفعّل الإدارة عضويتك، وتظهر فورًا في تطبيق الهاتف أيضًا، على الحساب نفسه.",
      "Ücretlendirme henüz açık değil. O zamana kadar üyeliğini yönetim tanımlar; üyelik aynı hesapta telefondaki uygulamada da hemen görünür.",
    ],
  "Instaliraj AhiBizz već sada": [
    "Install AhiBizz now",
    "Installiere AhiBizz schon jetzt",
    "ثبّت AhiBizz الآن",
    "AhiBizz'i şimdi yükle",
  ],
  "Radi kao aplikacija, odmah s početnog ekrana. Aplikacije za Play Store i App Store stižu uskoro.":
    [
      "It works like an app, right from your home screen. Apps for the Play Store and the App Store are coming soon.",
      "Es funktioniert wie eine App, direkt vom Startbildschirm. Apps für den Play Store und den App Store kommen bald.",
      "يعمل كتطبيق مباشرة من الشاشة الرئيسية. تطبيقات متجر Play ومتجر App Store قادمة قريبًا.",
      "Doğrudan ana ekrandan bir uygulama gibi çalışır. Play Store ve App Store uygulamaları yakında geliyor.",
    ],
  uskoro: ["soon", "bald", "قريبًا", "yakında"],
  Instaliraj: ["Install", "Installieren", "تثبيت", "Yükle"],
  "Provjeri svoj email": [
    "Check your email",
    "Prüfe deine E-Mails",
    "تحقق من بريدك الإلكتروني",
    "E-postanı kontrol et",
  ],
  "Poslali smo ti link na {email}. Otvori ga da potvrdiš adresu.": [
    "We sent a link to {email}. Open it to confirm your address.",
    "Wir haben dir einen Link an {email} geschickt. Öffne ihn, um deine Adresse zu bestätigen.",
    "أرسلنا رابطًا إلى {email}. افتحه لتأكيد عنوانك.",
    "{email} adresine bir bağlantı gönderdik. Adresini doğrulamak için aç.",
  ],
  "Potvrdi svoj email": [
    "Confirm your email",
    "Bestätige deine E-Mail",
    "أكّد بريدك الإلكتروني",
    "E-postanı doğrula",
  ],
  "Klikni na dugme da potvrdiš adresu.": [
    "Tap the button to confirm your address.",
    "Tippe auf die Schaltfläche, um deine Adresse zu bestätigen.",
    "اضغط الزر لتأكيد عنوانك.",
    "Adresini doğrulamak için düğmeye dokun.",
  ],
  sada: ["now", "jetzt", "الآن", "şimdi"],
  "Nalog je odobren": [
    "Your account is approved",
    "Dein Konto ist freigegeben",
    "تمت الموافقة على حسابك",
    "Hesabın onaylandı",
  ],
  "Administrator pregleda svaku registraciju. Javit ćemo ti na email.": [
    "An administrator reviews every registration. We will let you know by email.",
    "Ein Administrator prüft jede Registrierung. Wir melden uns per E-Mail.",
    "يراجع المشرف كل تسجيل. سنخبرك عبر البريد الإلكتروني.",
    "Bir yönetici her kaydı inceler. Sana e-postayla haber vereceğiz.",
  ],
  "Sve je spremno. Možeš ući u AhiBizz.": [
    "Everything is ready. You can enter AhiBizz.",
    "Alles ist bereit. Du kannst AhiBizz öffnen.",
    "كل شيء جاهز. يمكنك الدخول إلى AhiBizz.",
    "Her şey hazır. AhiBizz'e girebilirsin.",
  ],
  "Prihvatam {rules} i {privacy}.": [
    "I accept the {rules} and the {privacy}.",
    "Ich akzeptiere die {rules} und die {privacy}.",
    "أوافق على {rules} و{privacy}.",
    "{rules} ve {privacy} metinlerini kabul ediyorum.",
  ],

  // The landing page approved on 2026-12-02: menu, heading, the Ahi clip, AHI zajednica, the
  // questions and the closing call
  Mogućnosti: ["Features", "Funktionen", "المزايا", "Özellikler"],
  "Djelatnosti muslimana i muslimanki, na jednom mjestu.": [
    "Businesses of Muslim men and women, in one place.",
    "Betriebe von Musliminnen und Muslimen an einem Ort.",
    "أعمال المسلمين والمسلمات في مكان واحد.",
    "Müslüman erkek ve kadınların işletmeleri tek bir yerde.",
  ],
  "Djelatnosti muslimana i muslimanki, na jednom mjestu": [
    "Businesses of Muslim men and women, in one place",
    "Betriebe von Musliminnen und Muslimen an einem Ort",
    "أعمال المسلمين والمسلمات في مكان واحد",
    "Müslüman erkek ve kadınların işletmeleri tek bir yerde",
  ],
  "AhiBizz isključivo promoviše djelatnosti muslimana i muslimanki, praktičara. Pronađi restoran, majstora, smještaj ili vozilo, zakaži termin i piši vlasniku. Koristiti ga može svako.":
    [
      "AhiBizz promotes only the businesses of practising Muslim men and women. Find a restaurant, a craftsman, a place to stay or a vehicle, book an appointment and write to the owner. Anyone can use it.",
      "AhiBizz bewirbt ausschließlich Betriebe praktizierender Musliminnen und Muslime. Finde ein Restaurant, einen Handwerker, eine Unterkunft oder ein Fahrzeug, buche einen Termin und schreib dem Inhaber. Nutzen kann es jeder.",
      "يروّج AhiBizz حصريًا لأعمال المسلمين والمسلمات الملتزمين. ابحث عن مطعم أو حِرفي أو مكان إقامة أو مركبة، واحجز موعدًا وراسل صاحب العمل. يمكن لأي شخص استخدامه.",
      "AhiBizz yalnızca dinini yaşayan Müslüman erkek ve kadınların işletmelerini tanıtır. Restoran, usta, konaklama ya da araç bul, randevu al ve işletme sahibine yaz. Herkes kullanabilir.",
    ],
  "otvoreno sada": ["open now", "jetzt geöffnet", "مفتوح الآن", "şimdi açık"],
  "Termin potvrđen": [
    "Appointment confirmed",
    "Termin bestätigt",
    "تم تأكيد الموعد",
    "Randevu onaylandı",
  ],
  "sutra 10:00": ["tomorrow 10:00", "morgen 10:00", "غدًا 10:00", "yarın 10:00"],
  "Šta je AhiBizz?": ["What is AhiBizz?", "Was ist AhiBizz?", "ما هو AhiBizz؟", "AhiBizz nedir?"],
  "Marketinška platforma isključivo za djelatnosti muslimana i muslimanki – praktičara – od vlasnika do kupca. Koristiti je može svako.":
    [
      "A marketing platform only for the businesses of practising Muslim men and women, from owner to customer. Anyone can use it.",
      "Eine Marketingplattform ausschließlich für Betriebe praktizierender Musliminnen und Muslime, vom Inhaber bis zum Kunden. Nutzen kann sie jeder.",
      "منصة تسويقية حصرية لأعمال المسلمين والمسلمات الملتزمين، من صاحب العمل إلى الزبون. يمكن لأي شخص استخدامها.",
      "Yalnızca dinini yaşayan Müslüman erkek ve kadınların işletmeleri için, işletme sahibinden müşteriye bir pazarlama platformu. Herkes kullanabilir.",
    ],
  "Ja sam Ahi.": ["I am Ahi.", "Ich bin Ahi.", "أنا Ahi.", "Ben Ahi'yim."],
  "AhiBizz isključivo promoviše djelatnosti muslimana i muslimanki, praktičara.": [
    "AhiBizz promotes only the businesses of practising Muslim men and women.",
    "AhiBizz bewirbt ausschließlich Betriebe praktizierender Musliminnen und Muslime.",
    "يروّج AhiBizz حصريًا لأعمال المسلمين والمسلمات الملتزمين.",
    "AhiBizz yalnızca dinini yaşayan Müslüman erkek ve kadınların işletmelerini tanıtır.",
  ],
  "Vidljiva svugdje": [
    "Visible everywhere",
    "Überall sichtbar",
    "ظاهر في كل مكان",
    "Her yerde görünür",
  ],
  "Tvoja djelatnost je vidljiva svugdje u svijetu.": [
    "Your business is visible all over the world.",
    "Dein Betrieb ist überall auf der Welt sichtbar.",
    "عملك ظاهر في كل مكان في العالم.",
    "İşletmen dünyanın her yerinde görünür.",
  ],
  "Ponuda, slike, radno vrijeme i Reels na jednom profilu.": [
    "Offer, photos, opening hours and Reels on one profile.",
    "Angebot, Bilder, Öffnungszeiten und Reels in einem Profil.",
    "العروض والصور وساعات العمل والـ Reels في ملف واحد.",
    "Teklif, fotoğraflar, çalışma saatleri ve Reels tek bir profilde.",
  ],
  "Umreži se · Partnerstva": [
    "Network · Partnerships",
    "Vernetzen · Partnerschaften",
    "تواصل · شراكات",
    "Ağ kur · Ortaklıklar",
  ],
  "Umreži se i nađi partnere.": [
    "Network and find partners.",
    "Vernetze dich und finde Partner.",
    "تواصل وابحث عن شركاء.",
    "Ağ kur ve ortak bul.",
  ],
  "Upoznaj druge vlasnike, dobavljače i saradnike.": [
    "Meet other owners, suppliers and collaborators.",
    "Lerne andere Inhaber, Lieferanten und Mitarbeiter kennen.",
    "تعرّف على أصحاب أعمال آخرين وموردين ومتعاونين.",
    "Diğer işletme sahipleri, tedarikçiler ve iş ortaklarıyla tanış.",
  ],
  "Na mapi svijeta": [
    "On the world map",
    "Auf der Weltkarte",
    "على خريطة العالم",
    "Dünya haritasında",
  ],
  "Nađu te na mapi, bilo gdje u svijetu.": [
    "People find you on the map, anywhere in the world.",
    "Man findet dich auf der Karte, überall auf der Welt.",
    "يجدك الناس على الخريطة، في أي مكان في العالم.",
    "Seni haritada bulurlar, dünyanın her yerinde.",
  ],
  "U tvom gradu ili dok su na putu.": [
    "In your city or while they travel.",
    "In deiner Stadt oder unterwegs.",
    "في مدينتك أو أثناء سفرهم.",
    "Şehrinde ya da yoldayken.",
  ],
  "Od vlasnika do kupca.": [
    "From owner to customer.",
    "Vom Inhaber zum Kunden.",
    "من صاحب العمل إلى الزبون.",
    "İşletme sahibinden müşteriye.",
  ],
  "Vidimo se na AhiBizzu.": [
    "See you on AhiBizz.",
    "Wir sehen uns auf AhiBizz.",
    "نراك على AhiBizz.",
    "AhiBizz'de görüşürüz.",
  ],
  "Restoran · Sarajevo": [
    "Restaurant · Sarajevo",
    "Restaurant · Sarajevo",
    "مطعم · سراييفو",
    "Restoran · Saraybosna",
  ],
  "Otvoreno do 22:00": [
    "Open until 22:00",
    "Geöffnet bis 22:00",
    "مفتوح حتى 22:00",
    "22:00'ye kadar açık",
  ],
  Ponuda: ["Offer", "Angebot", "العروض", "Teklif"],
  "Domaći doručak": [
    "Home-style breakfast",
    "Hausgemachtes Frühstück",
    "فطور منزلي",
    "Ev usulü kahvaltı",
  ],
  "Svaki dan od 8:00": [
    "Every day from 8:00",
    "Täglich ab 8:00",
    "كل يوم من 8:00",
    "Her gün 8:00'den itibaren",
  ],
  "Ketering za skupove": [
    "Catering for events",
    "Catering für Veranstaltungen",
    "تموين للمناسبات",
    "Toplantılar için catering",
  ],
  "Na upit": ["On request", "Auf Anfrage", "عند الطلب", "Talep üzerine"],
  Umrežavanje: ["Networking", "Vernetzung", "التواصل", "Ağ kurma"],
  "Vlasnici s kojima radiš": [
    "Owners you work with",
    "Inhaber, mit denen du arbeitest",
    "أصحاب أعمال تعمل معهم",
    "Birlikte çalıştığın işletme sahipleri",
  ],
  "Majstori · Zenica": [
    "Craftsmen · Zenica",
    "Handwerker · Zenica",
    "حِرفيون · زينيتسا",
    "Ustalar · Zenica",
  ],
  "Partneri ste": ["You are partners", "Ihr seid Partner", "أنتما شريكان", "Ortaksınız"],
  "Restorani u blizini": [
    "Restaurants nearby",
    "Restaurants in der Nähe",
    "مطاعم قريبة",
    "Yakındaki restoranlar",
  ],
  "Otvoreno · 450 m": ["Open · 450 m", "Geöffnet · 450 m", "مفتوح · 450 م", "Açık · 450 m"],
  "Ime dolazi od ahija – bratstava zanatlija i trgovaca koja su stoljećima čuvala pošten rad.": [
    "The name comes from the ahis – brotherhoods of craftsmen and merchants who kept honest work alive for centuries.",
    "Der Name kommt von den Ahis – Bruderschaften von Handwerkern und Händlern, die über Jahrhunderte ehrliche Arbeit bewahrten.",
    "يأتي الاسم من الأخيّة – أخويّات الحِرفيين والتجار التي حافظت على العمل الشريف لقرون.",
    "Ad, yüzyıllar boyunca dürüst çalışmayı koruyan esnaf ve tüccar kardeşlikleri olan Ahilerden gelir.",
  ],
  "Naša vizija: udruženje članova AhiBizza i zajedničko sjedište – mjesto gdje se upoznajemo, učimo i pokrećemo stvari zajedno. Otvaramo je kad bude spremna.":
    [
      "Our vision: an association of AhiBizz members and a shared home – a place where we meet, learn and start things together. We open it when it is ready.",
      "Unsere Vision: ein Verein der AhiBizz-Mitglieder und ein gemeinsamer Sitz – ein Ort, an dem wir uns kennenlernen, lernen und gemeinsam etwas anstoßen. Wir eröffnen ihn, wenn er bereit ist.",
      "رؤيتنا: جمعية لأعضاء AhiBizz ومقرّ مشترك – مكان نتعارف فيه ونتعلّم ونطلق المبادرات معًا. نفتحه حين يكون جاهزًا.",
      "Vizyonumuz: AhiBizz üyelerinin bir derneği ve ortak bir merkez – tanıştığımız, öğrendiğimiz ve birlikte işler başlattığımız bir yer. Hazır olduğunda açacağız.",
    ],
  "Ko može objaviti djelatnost?": [
    "Who can publish a business?",
    "Wer kann einen Betrieb veröffentlichen?",
    "من يمكنه نشر نشاط تجاري؟",
    "Kim işletme yayınlayabilir?",
  ],
  "AhiBizz isključivo promoviše djelatnosti muslimana i muslimanki, praktičara. Administracija prije objave pregleda podatke o djelatnosti.":
    [
      "AhiBizz promotes only the businesses of practising Muslim men and women. Before publication, the administration reviews the business details.",
      "AhiBizz bewirbt ausschließlich Betriebe praktizierender Musliminnen und Muslime. Vor der Veröffentlichung prüft die Verwaltung die Angaben zum Betrieb.",
      "يروّج AhiBizz حصريًا لأعمال المسلمين والمسلمات الملتزمين. تراجع الإدارة بيانات النشاط التجاري قبل نشره.",
      "AhiBizz yalnızca dinini yaşayan Müslüman erkek ve kadınların işletmelerini tanıtır. Yönetim yayından önce işletme bilgilerini inceler.",
    ],
  "Mogu li koristiti AhiBizz ako nemam djelatnost?": [
    "Can I use AhiBizz if I have no business?",
    "Kann ich AhiBizz ohne eigenen Betrieb nutzen?",
    "هل يمكنني استخدام AhiBizz إن لم يكن لدي نشاط تجاري؟",
    "İşletmem yoksa AhiBizz'i kullanabilir miyim?",
  ],
  "Da. Pretraga, mapa, poruke, termini i rezervacije su za svakoga.": [
    "Yes. Search, the map, messages, appointments and bookings are for everyone.",
    "Ja. Suche, Karte, Nachrichten, Termine und Buchungen sind für alle da.",
    "نعم. البحث والخريطة والرسائل والمواعيد والحجوزات متاحة للجميع.",
    "Evet. Arama, harita, mesajlar, randevular ve rezervasyonlar herkes içindir.",
  ],
  "Ne. Članarina ne daje nikakvu oznaku provjere ni Halal oznaku.": [
    "No. A membership gives no verification mark and no Halal mark.",
    "Nein. Eine Mitgliedschaft gibt weder ein Prüfzeichen noch ein Halal-Zeichen.",
    "لا. العضوية لا تمنح أي شارة تحقق ولا شارة حلال.",
    "Hayır. Üyelik hiçbir doğrulama işareti ya da Helal işareti vermez.",
  ],
  "Otvaramo uskoro.": ["Opening soon.", "Wir öffnen bald.", "نفتتح قريبًا.", "Yakında açılıyoruz."],
  // "Naša vizija" on /zajednica and the 3D model of the headquarters
  "Naši planovi": ["Our plans", "Unsere Pläne", "خططنا", "Planlarımız"],
  "Naša vizija": ["Our vision", "Unsere Vision", "رؤيتنا", "Vizyonumuz"],
  "Želimo izgraditi jedno veliko udruženje čiji se članovi međusobno pomažu, i sjedište koje nas okuplja, kao na prikazu ispod. Allahovom dozvolom, jednog dana će se to ostvariti. Ovo su naši planovi, a ti možeš biti dio njih.":
    [
      "We want to build one large association whose members help one another, and a headquarters that brings us together, as in the picture below. With Allah's permission, one day it will come true. These are our plans, and you can be part of them.",
      "Wir möchten einen großen Verein aufbauen, dessen Mitglieder einander helfen, und einen Sitz, der uns zusammenbringt, wie auf dem Bild unten. Mit Allahs Erlaubnis wird das eines Tages wahr. Das sind unsere Pläne, und du kannst ein Teil davon sein.",
      "نريد أن نبني جمعية كبيرة يساعد أعضاؤها بعضهم بعضًا، ومقرًا يجمعنا، كما في الصورة أدناه. بإذن الله سيتحقق ذلك يومًا ما. هذه خططنا، ويمكنك أن تكون جزءًا منها.",
      "Üyelerinin birbirine yardım ettiği büyük bir dernek ve bizi bir araya getiren, aşağıdaki görseldeki gibi bir merkez kurmak istiyoruz. Allah'ın izniyle bir gün bu gerçekleşecek. Bunlar bizim planlarımız ve sen de bunların bir parçası olabilirsin.",
    ],
  "Idejni prikaz sjedišta AhiBizza u sumrak: staklena zgrada na tri sprata s osvijetljenim natpisom ahibizz, drveće i ljudi ispred ulaza.":
    [
      "Concept view of the AhiBizz headquarters at dusk: a three-storey glass building with a lit ahibizz sign, trees and people in front of the entrance.",
      "Entwurfsansicht des AhiBizz-Sitzes in der Dämmerung: ein dreistöckiges Glasgebäude mit beleuchtetem ahibizz-Schriftzug, Bäume und Menschen vor dem Eingang.",
      "تصور مبدئي لمقر AhiBizz عند الغسق: مبنى زجاجي من ثلاثة طوابق بلافتة ahibizz مضيئة، وأشجار وأشخاص أمام المدخل.",
      "AhiBizz merkezinin alacakaranlıkta konsept görünümü: ışıklı ahibizz yazılı üç katlı cam bina, girişin önünde ağaçlar ve insanlar.",
    ],
  "Pogledaj 3D model": [
    "View the 3D model",
    "3D-Modell ansehen",
    "شاهد النموذج ثلاثي الأبعاد",
    "3D modeli gör",
  ],
  "Oko 6 MB. Okreći zgradu i biraj pogled.": [
    "About 6 MB. Turn the building and pick a view.",
    "Etwa 6 MB. Dreh das Gebäude und wähle eine Ansicht.",
    "نحو 6 ميغابايت. أدر المبنى واختر زاوية العرض.",
    "Yaklaşık 6 MB. Binayı döndür ve bir görünüm seç.",
  ],
  "Sjedište u 3D": ["Headquarters in 3D", "Sitz in 3D", "المقر بتقنية ثلاثية الأبعاد", "3D merkez"],
  "Učitavam 3D model…": [
    "Loading the 3D model…",
    "3D-Modell wird geladen…",
    "جارٍ تحميل النموذج ثلاثي الأبعاد…",
    "3D model yükleniyor…",
  ],
  "Učitavam 3D model… {loaded} od {total} MB": [
    "Loading the 3D model… {loaded} of {total} MB",
    "3D-Modell wird geladen… {loaded} von {total} MB",
    "جارٍ تحميل النموذج ثلاثي الأبعاد… {loaded} من {total} ميغابايت",
    "3D model yükleniyor… {loaded} / {total} MB",
  ],
  "Slažem zgradu…": [
    "Putting the building together…",
    "Das Gebäude wird aufgebaut…",
    "جارٍ تركيب المبنى…",
    "Bina hazırlanıyor…",
  ],
  "Model se nije učitao.": [
    "The model did not load.",
    "Das Modell wurde nicht geladen.",
    "لم يتم تحميل النموذج.",
    "Model yüklenemedi.",
  ],
  "Tvoj uređaj ne može prikazati 3D model.": [
    "Your device cannot show the 3D model.",
    "Dein Gerät kann das 3D-Modell nicht anzeigen.",
    "لا يستطيع جهازك عرض النموذج ثلاثي الأبعاد.",
    "Cihazın 3D modeli gösteremiyor.",
  ],
  "Prevuci za okretanje · točkić ili dva prsta za zum": [
    "Drag to turn · wheel or two fingers to zoom",
    "Ziehen zum Drehen · Mausrad oder zwei Finger zum Zoomen",
    "اسحب للتدوير · العجلة أو إصبعان للتكبير",
    "Döndürmek için sürükle · yakınlaştırmak için tekerlek veya iki parmak",
  ],
  Pogled: ["View", "Ansicht", "العرض", "Görünüm"],
  "Vožnja oko zgrade": [
    "Drive around the building",
    "Fahrt um das Gebäude",
    "جولة حول المبنى",
    "Bina çevresinde tur",
  ],
  "Preko ugla": ["Across the corner", "Über die Ecke", "من الزاوية", "Köşeden"],
  "Ulaz i parking": [
    "Entrance and parking",
    "Eingang und Parkplatz",
    "المدخل والموقف",
    "Giriş ve otopark",
  ],
  Odozgo: ["From above", "Von oben", "من الأعلى", "Yukarıdan"],
  "Doba dana": ["Time of day", "Tageszeit", "وقت اليوم", "Günün saati"],
  Sumrak: ["Dusk", "Dämmerung", "الغسق", "Alacakaranlık"],
  Noć: ["Night", "Nacht", "الليل", "Gece"],
  "3D model sjedišta. Prevuci ili koristi strelice za pomjeranje pogleda.": [
    "3D model of the headquarters. Drag or use the arrow keys to move the view.",
    "3D-Modell des Sitzes. Ziehen oder die Pfeiltasten nutzen, um die Ansicht zu bewegen.",
    "نموذج ثلاثي الأبعاد للمقر. اسحب أو استخدم مفاتيح الأسهم لتحريك العرض.",
    "Merkezin 3D modeli. Görünümü hareket ettirmek için sürükle veya ok tuşlarını kullan.",
  ],
  "Šta planiramo u sjedištu": [
    "What we plan in the headquarters",
    "Was wir im Sitz planen",
    "ما نخطط له في المقر",
    "Merkezde neler planlıyoruz",
  ],
  "Kancelarije za pregovore": [
    "Negotiation offices",
    "Büros für Verhandlungen",
    "مكاتب للمفاوضات",
    "Görüşme ofisleri",
  ],
  "Mirno mjesto za dogovore između članova i partnera.": [
    "A quiet place for agreements between members and partners.",
    "Ein ruhiger Ort für Absprachen zwischen Mitgliedern und Partnern.",
    "مكان هادئ للاتفاقات بين الأعضاء والشركاء.",
    "Üyeler ve ortaklar arasındaki anlaşmalar için sakin bir yer.",
  ],
  "Kancelarije za članove": [
    "Offices for members",
    "Büros für Mitglieder",
    "مكاتب للأعضاء",
    "Üyeler için ofisler",
  ],
  "Prostor u kojem članovi rade i primaju ljude.": [
    "A space where members work and receive people.",
    "Ein Raum, in dem Mitglieder arbeiten und Besuch empfangen.",
    "مساحة يعمل فيها الأعضاء ويستقبلون الناس.",
    "Üyelerin çalıştığı ve insanları ağırladığı bir alan.",
  ],
  "Konferencijske sale": [
    "Conference halls",
    "Konferenzsäle",
    "قاعات مؤتمرات",
    "Konferans salonları",
  ],
  "Za sastanke, prezentacije i okupljanja zajednice.": [
    "For meetings, presentations and community gatherings.",
    "Für Besprechungen, Präsentationen und Treffen der Gemeinschaft.",
    "للاجتماعات والعروض ولقاءات المجتمع.",
    "Toplantılar, sunumlar ve topluluk buluşmaları için.",
  ],
  "Prostorije za savjetodavne i poslovne razgovore": [
    "Rooms for advisory and business talks",
    "Räume für Beratungs- und Geschäftsgespräche",
    "غرف للاستشارات والمحادثات التجارية",
    "Danışma ve iş görüşmeleri için odalar",
  ],
  "Savjet od iskusnijih članova, licem u lice.": [
    "Advice from more experienced members, face to face.",
    "Rat von erfahreneren Mitgliedern, von Angesicht zu Angesicht.",
    "نصيحة من أعضاء أكثر خبرة، وجهًا لوجه.",
    "Daha deneyimli üyelerden yüz yüze tavsiye.",
  ],
  "Coworking prostor": [
    "Coworking space",
    "Coworking-Bereich",
    "مساحة عمل مشتركة",
    "Ortak çalışma alanı",
  ],
  "Zajednički radni stolovi za članove koji rade sami.": [
    "Shared desks for members who work on their own.",
    "Gemeinsame Arbeitstische für Mitglieder, die allein arbeiten.",
    "مكاتب مشتركة للأعضاء الذين يعملون بمفردهم.",
    "Tek başına çalışan üyeler için ortak masalar.",
  ],
  "Sala za edukacije i radionice": [
    "Hall for training and workshops",
    "Saal für Schulungen und Workshops",
    "قاعة للتدريب وورش العمل",
    "Eğitim ve atölye salonu",
  ],
  "Predavanja, kursevi i radionice za članove.": [
    "Talks, courses and workshops for members.",
    "Vorträge, Kurse und Workshops für Mitglieder.",
    "محاضرات ودورات وورش عمل للأعضاء.",
    "Üyeler için konuşmalar, kurslar ve atölyeler.",
  ],
  "Prostor za namaz": ["Prayer room", "Gebetsraum", "مصلى", "Mescit"],
  "Mirna prostorija za namaz tokom radnog dana.": [
    "A quiet room for prayer during the working day.",
    "Ein ruhiger Raum für das Gebet während des Arbeitstages.",
    "غرفة هادئة للصلاة خلال يوم العمل.",
    "İş günü boyunca namaz için sakin bir oda.",
  ],
  "Kafeterija i snack bar": [
    "Café and snack bar",
    "Café und Snackbar",
    "مقهى ومطعم وجبات خفيفة",
    "Kafeterya ve snack bar",
  ],
  "Kafa, nešto za pojesti i razgovor između sastanaka.": [
    "Coffee, something to eat and a chat between meetings.",
    "Kaffee, etwas zu essen und ein Gespräch zwischen den Terminen.",
    "قهوة وشيء للأكل وحديث بين الاجتماعات.",
    "Toplantılar arasında kahve, bir şeyler yemek ve sohbet.",
  ],
  "Teniski teren": ["Tennis court", "Tennisplatz", "ملعب تنس", "Tenis kortu"],
  "Sport i druženje na otvorenom.": [
    "Sport and time together outdoors.",
    "Sport und Geselligkeit im Freien.",
    "رياضة ولقاءات في الهواء الطلق.",
    "Açık havada spor ve buluşma.",
  ],
  "Stolni tenis": ["Table tennis", "Tischtennis", "تنس الطاولة", "Masa tenisi"],
  "Kratka pauza i igra s kolegama.": [
    "A short break and a game with colleagues.",
    "Eine kurze Pause und ein Spiel mit Kollegen.",
    "استراحة قصيرة ولعبة مع الزملاء.",
    "Kısa bir mola ve arkadaşlarla bir oyun.",
  ],
  "Mjesta za članove i goste.": [
    "Spaces for members and guests.",
    "Plätze für Mitglieder und Gäste.",
    "أماكن للأعضاء والضيوف.",
    "Üyeler ve misafirler için yerler.",
  ],
  "Prikaz je idejno rješenje, a ne projekat u izgradnji. Za sjedište sada ne prikupljamo novac.": [
    "The picture is a concept, not a project under construction. We are not collecting money for the headquarters now.",
    "Das Bild ist ein Entwurf, kein Bauprojekt. Für den Sitz sammeln wir derzeit kein Geld.",
    "الصورة تصور مبدئي وليست مشروعًا قيد البناء. لا نجمع الآن أي أموال للمقر.",
    "Görsel bir konsepttir, yapım aşamasında bir proje değildir. Merkez için şu anda para toplamıyoruz.",
  ],
  "Budi dio zajednice": [
    "Be part of the community",
    "Werde Teil der Gemeinschaft",
    "كن جزءًا من المجتمع",
    "Topluluğun parçası ol",
  ],
  // "Za sestre": the benefits are a switch in the account's settings (no longer "Uskoro")
  "Uključi ih u postavkama naloga: filter „Vodi sestra“ u pretrazi, termin kod žena iz osoblja i sama biraš ko ti može pisati.":
    [
      "Turn them on in your account settings: the “Sister-led” filter in search, appointments with women on the staff, and you choose who may write to you.",
      "Schalte sie in den Kontoeinstellungen ein: der Filter „Von Schwester geführt“ in der Suche, Termine bei Frauen im Team, und du bestimmst, wer dir schreiben darf.",
      "فعّليها في إعدادات الحساب: فلتر «تديره أخت» في البحث، والمواعيد لدى النساء من الطاقم، وأنتِ تختارين من يمكنه مراسلتك.",
      "Hesap ayarlarından aç: aramada “Kız kardeş işletiyor” filtresi, kadın personelle randevu ve sana kimin yazabileceğini sen seçersin.",
    ],
  "Uključi u postavkama": [
    "Turn on in settings",
    "In den Einstellungen einschalten",
    "فعّليها في الإعدادات",
    "Ayarlardan aç",
  ],
  // Descriptions of the public pages search engines may index (lib/seo.ts)
  "Kako AhiBizz čuva tvoje podatke i kako doći do podrške.": [
    "How AhiBizz keeps your data and how to reach support.",
    "Wie AhiBizz deine Daten schützt und wie du den Support erreichst.",
    "كيف يحفظ AhiBizz بياناتك وكيف تصل إلى الدعم.",
    "AhiBizz verilerini nasıl korur ve desteğe nasıl ulaşırsın.",
  ],
  "Pravila koja vrijede za sve članove i djelatnosti na AhiBizzu.": [
    "The rules for every member and business on AhiBizz.",
    "Die Regeln für alle Mitglieder und Betriebe auf AhiBizz.",
    "القواعد التي تسري على جميع الأعضاء والأنشطة في AhiBizz.",
    "AhiBizz'deki tüm üyeler ve işletmeler için geçerli kurallar.",
  ],
  "Kako zatražiti brisanje AhiBizz naloga i podataka.": [
    "How to request deletion of your AhiBizz account and data.",
    "So beantragst du die Löschung deines AhiBizz-Kontos und deiner Daten.",
    "كيف تطلب حذف حساب AhiBizz والبيانات.",
    "AhiBizz hesabının ve verilerin silinmesini nasıl talep edersin.",
  ],
  "Instaliraj AhiBizz na telefon ili računar.": [
    "Install AhiBizz on your phone or computer.",
    "Installiere AhiBizz auf deinem Handy oder Computer.",
    "ثبّت AhiBizz على هاتفك أو حاسوبك.",
    "AhiBizz'i telefonuna veya bilgisayarına yükle.",
  ],
};
