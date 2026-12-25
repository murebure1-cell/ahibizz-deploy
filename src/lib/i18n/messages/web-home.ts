import type { Messages } from "./types";

// The signed-in web home (boards RacPocetna and RacPocetnaSvijetla, 2026-12-03): greeting and
// search, "Pitaj AhiDota", "Za tebe", categories, "Istaknuto", "U blizini", Reels, the newest
// businesses with the invitation, and the AHI cards. Phones keep the phone home and its texts.
export const webHome: Messages = {
  // The phone home and search as in the Play app
  "Istakni se među ostalima.": [
    "Stand out from the rest.",
    "Heb dich von den anderen ab.",
    "تميّز بين الآخرين.",
    "Diğerlerinin arasından sıyrıl.",
  ],
  "Budi prvi koga vide u tvom gradu.": [
    "Be the first one people see in your city.",
    "Sei der Erste, den man in deiner Stadt sieht.",
    "كن أول من يراه الناس في مدينتك.",
    "Şehrinde ilk görülen sen ol.",
  ],
  "Najbolje ocijenjeno": ["Top rated", "Bestbewertet", "الأعلى تقييمًا", "En yüksek puanlı"],
  "Naša mreža u svijetu": [
    "Our network in the world",
    "Unser Netzwerk in der Welt",
    "شبكتنا في العالم",
    "Dünyadaki ağımız",
  ],
  "Okreni globus i otvori državu.": [
    "Turn the globe and open a country.",
    "Dreh den Globus und öffne ein Land.",
    "أدر الكرة وافتح دولة.",
    "Küreyi çevir ve bir ülke aç.",
  ],
  Globus: ["Globe", "Globus", "الكرة الأرضية", "Küre"],
  "Otvori globus": ["Open the globe", "Globus öffnen", "افتح الكرة الأرضية", "Küreyi aç"],
  "Gdje ima halal mesnica u Tuzli?": [
    "Where is a halal butcher in Tuzla?",
    "Wo gibt es eine Halal-Metzgerei in Tuzla?",
    "أين أجد ملحمة حلال في توزلا؟",
    "Tuzla'da helal kasap nerede var?",
  ],
  "Promijeni grad": ["Change city", "Stadt ändern", "غيّر المدينة", "Şehri değiştir"],
  "Traži djelatnost, uslugu ili grad": [
    "Search a business, service or city",
    "Betrieb, Leistung oder Stadt suchen",
    "ابحث عن نشاط أو خدمة أو مدينة",
    "İşletme, hizmet veya şehir ara",
  ],

  // Frequent searches under the search field
  "Često traženo": ["Popular searches", "Häufig gesucht", "عمليات بحث شائعة", "Sık aranan"],
  Frizer: ["Hairdresser", "Friseur", "مصفف شعر", "Kuaför"],
  Mesnica: ["Butcher's", "Metzgerei", "ملحمة", "Kasap"],

  // The free slot beside the search
  "Slobodan termin danas": [
    "Free slot today",
    "Freier Termin heute",
    "موعد متاح اليوم",
    "Bugün boş randevu",
  ],

  // Greeting and search
  "Selam, {name}.": ["Selam, {name}.", "Selam, {name}.", "سلام، {name}.", "Selam, {name}."],
  "Selam.": ["Selam.", "Selam.", "سلام.", "Selam."],
  "Šta ti danas treba?": [
    "What do you need today?",
    "Was brauchst du heute?",
    "ماذا تحتاج اليوم؟",
    "Bugün neye ihtiyacın var?",
  ],
  "Usluga, djelatnost ili mjesto…": [
    "Service, business or place…",
    "Service, Betrieb oder Ort…",
    "خدمة أو نشاط تجاري أو مكان…",
    "Hizmet, işletme veya yer…",
  ],

  // Pitaj Dota: Dot answers with the help centre's own topics
  "Pitaj AhiDota": ["Ask AhiDot", "Frag AhiDot", "اسأل AhiDot", "AhiDot'a sor"],
  savjetnik: ["advisor", "Berater", "مستشار", "danışman"],
  "Selam! Ja sam AhiDot, savjetnik AhiBizza. Pitaj me kako naći uslugu, zakazati termin ili objaviti djelatnost.":
    [
      "Selam! I'm AhiDot, AhiBizz's advisor. Ask me how to find a service, book an appointment or publish a business.",
      "Selam! Ich bin AhiDot, der Berater von AhiBizz. Frag mich, wie du einen Service findest, einen Termin buchst oder einen Betrieb veröffentlichst.",
      "سلام! أنا AhiDot، مستشار AhiBizz. اسألني كيف تجد خدمة أو تحجز موعدًا أو تنشر نشاطًا تجاريًا.",
      "Selam! Ben AhiDot, AhiBizz'in danışmanıyım. Bana bir hizmeti nasıl bulacağını, randevu almayı ya da işletme yayımlamayı sor.",
    ],
  "Slušam… Napiši šta ti treba, pa ću ti pokazati gdje i kako.": [
    "Listening… Write what you need and I'll show you where and how.",
    "Ich höre zu… Schreib, was du brauchst, und ich zeige dir, wo und wie.",
    "أستمع… اكتب ما تحتاجه وسأريك أين وكيف.",
    "Dinliyorum… Neye ihtiyacın olduğunu yaz, sana nerede ve nasıl olduğunu göstereyim.",
  ],
  "To još ne znam. Mogu te poslati na pretragu ili u pomoć.": [
    "I don't know that yet. I can send you to search or to help.",
    "Das weiß ich noch nicht. Ich kann dich zur Suche oder zur Hilfe schicken.",
    "لا أعرف ذلك بعد. يمكنني أن أرسلك إلى البحث أو إلى المساعدة.",
    "Bunu henüz bilmiyorum. Seni aramaya ya da yardıma yönlendirebilirim.",
  ],
  "Razmišljam…": ["Thinking…", "Ich überlege…", "أفكّر…", "Düşünüyorum…"],
  "Danas je bilo dosta pitanja. Javi se sutra; dotad su tu pretraga i pomoć.": [
    "There have been plenty of questions today. Come back tomorrow; until then search and help are here.",
    "Heute gab es schon viele Fragen. Komm morgen wieder; bis dahin gibt es die Suche und die Hilfe.",
    "كانت هناك أسئلة كثيرة اليوم. عُد غدًا؛ وحتى ذلك الحين البحث والمساعدة هنا.",
    "Bugün epey soru soruldu. Yarın yine gel; o zamana kadar arama ve yardım burada.",
  ],
  "Više u pomoći": [
    "More in help",
    "Mehr in der Hilfe",
    "المزيد في المساعدة",
    "Yardımda daha fazlası",
  ],
  "Traži u djelatnostima": [
    "Search businesses",
    "In Betrieben suchen",
    "ابحث في الأنشطة التجارية",
    "İşletmelerde ara",
  ],
  "Otvori pomoć": ["Open help", "Hilfe öffnen", "افتح المساعدة", "Yardımı aç"],
  "Pitanje za AhiDota": [
    "Question for AhiDot",
    "Frage an AhiDot",
    "سؤال لAhiDot",
    "AhiDot için soru",
  ],
  "Napiši AhiDotu…": ["Write to AhiDot…", "Schreib AhiDot…", "اكتب لAhiDot…", "AhiDot'a yaz…"],
  "Pošalji pitanje": ["Send question", "Frage senden", "أرسل السؤال", "Soruyu gönder"],
  "Kako zakazati termin?": [
    "How do I book an appointment?",
    "Wie buche ich einen Termin?",
    "كيف أحجز موعدًا؟",
    "Nasıl randevu alırım?",
  ],
  "Kako objaviti djelatnost?": [
    "How do I publish a business?",
    "Wie veröffentliche ich einen Betrieb?",
    "كيف أنشر نشاطًا تجاريًا؟",
    "Nasıl işletme yayımlarım?",
  ],
  "Kako objaviti reel?": [
    "How do I post a reel?",
    "Wie veröffentliche ich ein Reel?",
    "كيف أنشر ريلًا؟",
    "Nasıl reel paylaşırım?",
  ],
  "AhiDot kaže kad nešto ne zna i šalje te na pravu stranu.": [
    "AhiDot says when it doesn't know something and sends you to the right page.",
    "AhiDot sagt, wenn es etwas nicht weiß, und schickt dich auf die richtige Seite.",
    "يقول AhiDot عندما لا يعرف شيئًا ويرسلك إلى الصفحة الصحيحة.",
    "AhiDot bir şeyi bilmediğinde söyler ve seni doğru sayfaya yönlendirir.",
  ],

  // Za tebe
  "Za tebe": ["For you", "Für dich", "لك", "Senin için"],
  "{day} u {time}": ["{day} at {time}", "{day} um {time}", "{day} الساعة {time}", "{day} {time}"],
  "Nemaš zakazanih termina": [
    "No appointments booked",
    "Keine gebuchten Termine",
    "لا توجد مواعيد محجوزة",
    "Planlanmış randevun yok",
  ],
  "Kad zakažeš uslugu, termin stoji ovdje.": [
    "When you book a service, the appointment shows here.",
    "Wenn du einen Service buchst, steht der Termin hier.",
    "عندما تحجز خدمة، يظهر الموعد هنا.",
    "Bir hizmet için randevu aldığında burada görünür.",
  ],
  "Pronađi uslugu": ["Find a service", "Service finden", "ابحث عن خدمة", "Hizmet bul"],
  "Svi termini ({count})": [
    "All appointments ({count})",
    "Alle Termine ({count})",
    "كل المواعيد ({count})",
    "Tüm randevular ({count})",
  ],
  "Nema novih poruka": [
    "No new messages",
    "Keine neuen Nachrichten",
    "لا توجد رسائل جديدة",
    "Yeni mesaj yok",
  ],
  "Kad ti neko piše, poruka stoji ovdje.": [
    "When someone writes to you, the message shows here.",
    "Wenn dir jemand schreibt, steht die Nachricht hier.",
    "عندما يكتب لك أحد، تظهر الرسالة هنا.",
    "Biri sana yazdığında mesaj burada görünür.",
  ],
  "{count} nepročitan razgovor": [
    "{count} unread {count|conversation|conversations}",
    "{count} {count|ungelesene Unterhaltung|ungelesene Unterhaltungen}",
    "{count} {count|محادثة غير مقروءة|محادثات غير مقروءة}",
    "{count} okunmamış sohbet",
  ],
  "{count} nepročitana razgovora": [
    "{count} unread {count|conversation|conversations}",
    "{count} {count|ungelesene Unterhaltung|ungelesene Unterhaltungen}",
    "{count} {count|محادثة غير مقروءة|محادثات غير مقروءة}",
    "{count} okunmamış sohbet",
  ],
  "{count} nepročitanih razgovora": [
    "{count} unread {count|conversation|conversations}",
    "{count} {count|ungelesene Unterhaltung|ungelesene Unterhaltungen}",
    "{count} {count|محادثة غير مقروءة|محادثات غير مقروءة}",
    "{count} okunmamış sohbet",
  ],
  "{name}: „{text}“": [
    "{name}: “{text}”",
    "{name}: „{text}“",
    "{name}: «{text}»",
    "{name}: “{text}”",
  ],
  Objavljena: ["Published", "Veröffentlicht", "منشور", "Yayında"],
  "{count} pregled ove sedmice": [
    "{count} {count|view|views} this week",
    "{count} {count|Aufruf|Aufrufe} diese Woche",
    "{count} {count|مشاهدة|مشاهدات} هذا الأسبوع",
    "bu hafta {count} görüntüleme",
  ],
  "{count} pregleda ove sedmice": [
    "{count} {count|view|views} this week",
    "{count} {count|Aufruf|Aufrufe} diese Woche",
    "{count} {count|مشاهدة|مشاهدات} هذا الأسبوع",
    "bu hafta {count} görüntüleme",
  ],
  "Imaš djelatnost?": [
    "Have a business?",
    "Hast du einen Betrieb?",
    "هل لديك نشاط تجاري؟",
    "İşletmen var mı?",
  ],
  "Objavi je na AhiBizzu, da te ljudi nađu.": [
    "Publish it on AhiBizz so people can find you.",
    "Veröffentliche ihn auf AhiBizz, damit man dich findet.",
    "انشره على AhiBizz ليجدك الناس.",
    "AhiBizz'de yayımla, insanlar seni bulsun.",
  ],
  "{name} i još {count}": [
    "{name} and {count} more",
    "{name} und {count} weitere",
    "{name} و{count} أخرى",
    "{name} ve {count} tane daha",
  ],
  "Moja članarina": ["My membership", "Meine Mitgliedschaft", "عضويتي", "Üyeliğim"],
  "Jedna djelatnost": ["One business", "Ein Betrieb", "نشاط تجاري واحد", "Bir işletme"],
  "{count} od {limit} djelatnosti": [
    "{count} of {limit} businesses",
    "{count} von {limit} Betrieben",
    "{count} من {limit} أنشطة تجارية",
    "{limit} işletmeden {count}",
  ],
  "prvih 12 mjeseci bez plaćanja": [
    "first 12 months without payment",
    "die ersten 12 Monate ohne Zahlung",
    "أول 12 شهرًا دون دفع",
    "ilk 12 ay ödemesiz",
  ],
  "{count} od {limit} reela danas": [
    "{count} of {limit} reels today",
    "{count} von {limit} Reels heute",
    "{count} من {limit} ريلز اليوم",
    "bugün {limit} reelden {count}",
  ],
  "{count} od {limit} reela ove sedmice": [
    "{count} of {limit} reels this week",
    "{count} von {limit} Reels diese Woche",
    "{count} من {limit} ريلز هذا الأسبوع",
    "bu hafta {limit} reelden {count}",
  ],

  // Kategorije
  "{count} {count|djelatnost|djelatnosti}": [
    "{count} {count|business|businesses}",
    "{count} {count|Betrieb|Betriebe}",
    "{count} {count|نشاط تجاري|أنشطة تجارية}",
    "{count} işletme",
  ],
  "Još nema djelatnosti": [
    "No businesses yet",
    "Noch keine Betriebe",
    "لا أنشطة بعد",
    "Henüz işletme yok",
  ],
  "{count} kategorija": [
    "{count} {count|category|categories}",
    "{count} {count|Kategorie|Kategorien}",
    "{count} {count|فئة|فئات}",
    "{count} kategori",
  ],
  "{count} kategorije": [
    "{count} {count|category|categories}",
    "{count} {count|Kategorie|Kategorien}",
    "{count} {count|فئة|فئات}",
    "{count} kategori",
  ],

  // Istaknuto
  "bira administracija": [
    "chosen by the administration",
    "von der Verwaltung ausgewählt",
    "تختارها الإدارة",
    "yönetim seçer",
  ],
  Pogodnosti: ["Amenities", "Ausstattung", "المرافق", "Olanaklar"],
  "Slobodno danas u {time}": [
    "Free today at {time}",
    "Heute frei um {time}",
    "متاح اليوم الساعة {time}",
    "Bugün {time} boş",
  ],
  "Svaki dan {hours}": [
    "Every day {hours}",
    "Täglich {hours}",
    "كل يوم {hours}",
    "Her gün {hours}",
  ],
  "Danas {hours}": ["Today {hours}", "Heute {hours}", "اليوم {hours}", "Bugün {hours}"],
  "Danas zatvoreno": ["Closed today", "Heute geschlossen", "مغلق اليوم", "Bugün kapalı"],

  // U blizini
  "tvoja lokacija": ["your location", "dein Standort", "موقعك", "konumun"],
  "Uključi lokaciju ili izaberi grad, pa ti pokažemo šta je blizu.": [
    "Turn on location or choose a city and we'll show you what's close.",
    "Schalte den Standort ein oder wähle eine Stadt, dann zeigen wir dir, was in der Nähe ist.",
    "شغّل الموقع أو اختر مدينة وسنريك ما هو قريب.",
    "Konumu aç ya da bir şehir seç, yakında olanı gösterelim.",
  ],
  "Izaberi grad ili uključi lokaciju i mapa ih pokaže.": [
    "Choose a city or turn on location and the map shows them.",
    "Wähle eine Stadt oder schalte den Standort ein, dann zeigt die Karte sie.",
    "اختر مدينة أو شغّل الموقع وستعرضها الخريطة.",
    "Bir şehir seç ya da konumu aç, harita onları göstersin.",
  ],
  "Mapa trenutno nije dostupna. Djelatnosti su poredane po udaljenosti od tebe.": [
    "The map isn't available right now. Businesses are ordered by distance from you.",
    "Die Karte ist gerade nicht verfügbar. Die Betriebe sind nach Entfernung zu dir sortiert.",
    "الخريطة غير متاحة حاليًا. الأنشطة التجارية مرتبة حسب المسافة منك.",
    "Harita şu anda kullanılamıyor. İşletmeler sana olan uzaklığa göre sıralandı.",
  ],
  "Mapa se učitava. Djelatnosti su poredane po udaljenosti od tebe.": [
    "The map is loading. Businesses are ordered by distance from you.",
    "Die Karte wird geladen. Die Betriebe sind nach Entfernung zu dir sortiert.",
    "يتم تحميل الخريطة. الأنشطة التجارية مرتبة حسب المسافة منك.",
    "Harita yükleniyor. İşletmeler sana olan uzaklığa göre sıralandı.",
  ],
  "Mapa se učitava.": [
    "The map is loading.",
    "Die Karte wird geladen.",
    "يتم تحميل الخريطة.",
    "Harita yükleniyor.",
  ],

  // Reels
  "kratki videi djelatnosti": [
    "short videos of businesses",
    "kurze Videos von Betrieben",
    "فيديوهات قصيرة للأنشطة التجارية",
    "işletmelerin kısa videoları",
  ],
  "Svi reelovi": ["All reels", "Alle Reels", "كل الريلز", "Tüm reels"],
  "Reels tek počinju": [
    "Reels are just starting",
    "Reels fangen gerade an",
    "الريلز في بدايتها",
    "Reels yeni başlıyor",
  ],
  "Pokaži {name} u 30 sekundi.": [
    "Show {name} in 30 seconds.",
    "Zeig {name} in 30 Sekunden.",
    "اعرض {name} في 30 ثانية.",
    "{name} işletmesini 30 saniyede göster.",
  ],
  "Kratki video tvoje djelatnosti stoji 24 sata ovdje, na profilu i u Reelsima.": [
    "A short video of your business stays here, on its profile and in Reels for 24 hours.",
    "Ein kurzes Video deines Betriebs steht 24 Stunden hier, im Profil und in den Reels.",
    "يبقى فيديو قصير لنشاطك التجاري هنا وفي ملفه وفي الريلز لمدة 24 ساعة.",
    "İşletmenin kısa videosu 24 saat burada, profilinde ve Reels'te kalır.",
  ],
  "{name}: jedan reel dnevno.": [
    "{name}: one reel a day.",
    "{name}: ein Reel pro Tag.",
    "{name}: ريل واحد يوميًا.",
    "{name}: günde bir reel.",
  ],
  "{name}: jedan reel sedmično.": [
    "{name}: one reel a week.",
    "{name}: ein Reel pro Woche.",
    "{name}: ريل واحد أسبوعيًا.",
    "{name}: haftada bir reel.",
  ],
  "{name}: {count} reela sedmično.": [
    "{name}: {count} reels a week.",
    "{name}: {count} Reels pro Woche.",
    "{name}: {count} ريلز أسبوعيًا.",
    "{name}: haftada {count} reel.",
  ],
  "Kako objaviti": ["How to publish", "So veröffentlichst du", "كيف تنشر", "Nasıl yayımlanır"],

  // Novo na AhiBizzu and the invitation
  "Novo na AhiBizzu": ["New on AhiBizz", "Neu auf AhiBizz", "جديد على AhiBizz", "AhiBizz'de yeni"],
  "Ovdje se pojavljuje svaka nova djelatnost čim je administracija odobri.": [
    "Every new business appears here as soon as the administration approves it.",
    "Jeder neue Betrieb erscheint hier, sobald die Verwaltung ihn freigibt.",
    "يظهر هنا كل نشاط تجاري جديد بمجرد أن توافق عليه الإدارة.",
    "Her yeni işletme yönetim onaylar onaylamaz burada görünür.",
  ],
  "AhiBizz tek otvara vrata": [
    "AhiBizz is just opening its doors",
    "AhiBizz öffnet gerade erst seine Türen",
    "AhiBizz يفتح أبوابه للتو",
    "AhiBizz kapılarını yeni açıyor",
  ],
  "Znaš djelatnost koja treba biti ovdje?": [
    "Know a business that should be here?",
    "Kennst du einen Betrieb, der hierher gehört?",
    "هل تعرف نشاطًا تجاريًا يجب أن يكون هنا؟",
    "Burada olması gereken bir işletme biliyor musun?",
  ],
  "Pošalji joj poziv. Svaka nova djelatnost čini AhiBizz korisnijim za sve u tvom gradu.": [
    "Send it an invitation. Every new business makes AhiBizz more useful for everyone in your city.",
    "Schick ihm eine Einladung. Jeder neue Betrieb macht AhiBizz für alle in deiner Stadt nützlicher.",
    "أرسل له دعوة. كل نشاط تجاري جديد يجعل AhiBizz أكثر فائدة للجميع في مدينتك.",
    "Ona bir davet gönder. Her yeni işletme AhiBizz'i şehrindeki herkes için daha faydalı yapar.",
  ],
  "Pozovi djelatnost": [
    "Invite a business",
    "Betrieb einladen",
    "ادعُ نشاطًا تجاريًا",
    "İşletme davet et",
  ],
  "Objavi svoju": ["Publish yours", "Deinen veröffentlichen", "انشر نشاطك", "Kendininkini yayımla"],
  "Pridruži se AhiBizzu: objavi svoju djelatnost i neka te nađu.": [
    "Join AhiBizz: publish your business and let people find you.",
    "Mach mit bei AhiBizz: veröffentliche deinen Betrieb und lass dich finden.",
    "انضم إلى AhiBizz: انشر نشاطك التجاري ودع الناس يجدونك.",
    "AhiBizz'e katıl: işletmeni yayımla ve seni bulsunlar.",
  ],
  "Link je kopiran. Pošalji ga djelatnosti koju poznaješ.": [
    "Link copied. Send it to a business you know.",
    "Link kopiert. Schick ihn an einen Betrieb, den du kennst.",
    "تم نسخ الرابط. أرسله إلى نشاط تجاري تعرفه.",
    "Bağlantı kopyalandı. Tanıdığın bir işletmeye gönder.",
  ],
  "Kopiraj link i pošalji ga djelatnosti:": [
    "Copy the link and send it to the business:",
    "Kopiere den Link und schick ihn an den Betrieb:",
    "انسخ الرابط وأرسله إلى النشاط التجاري:",
    "Bağlantıyı kopyala ve işletmeye gönder:",
  ],

  // AHI
  "Zajednica muslimanskih djelatnosti": [
    "A community of Muslim businesses",
    "Eine Gemeinschaft muslimischer Betriebe",
    "مجتمع الأنشطة التجارية الإسلامية",
    "Müslüman işletmeler topluluğu",
  ],
  "Mudaraba, Mušaraka, Murabaha i drugi. Prijava investitora, bez novca kroz aplikaciju.": [
    "Mudaraba, Musharaka, Murabaha and others. Investor application, no money through the app.",
    "Mudaraba, Muscharaka, Murabaha und weitere. Bewerbung als Investor, kein Geld über die App.",
    "المضاربة والمشاركة والمرابحة وغيرها. طلب المستثمر، دون أموال عبر التطبيق.",
    "Mudaraba, Muşaraka, Murabaha ve diğerleri. Yatırımcı başvurusu, uygulama üzerinden para yok.",
  ],
  "{count} od {limit} reelova danas": [
    "{count} of {limit} reels today",
    "{count} von {limit} Reels heute",
    "{count} من {limit} ريلز اليوم",
    "bugün {limit} reelden {count}",
  ],
  "{count} od {limit} reelova ove sedmice": [
    "{count} of {limit} reels this week",
    "{count} von {limit} Reels diese Woche",
    "{count} من {limit} ريلز هذا الأسبوع",
    "bu hafta {limit} reelden {count}",
  ],
};
