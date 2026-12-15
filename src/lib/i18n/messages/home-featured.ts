import type { Messages } from "./types";

// "Istaknuto" on the home (migration 0075): chosen by the administration alone, never by a paid
// promotion or a package, and no mark of verification. The home's line under the heading and
// the administration's screen "Istaknute na početnoj".
export const homeFeatured: Messages = {
  // The home page
  "Izdvojila administracija AhiBizza": [
    "Chosen by the AhiBizz administration",
    "Ausgewählt von der AhiBizz-Verwaltung",
    "اختارتها إدارة AhiBizz",
    "AhiBizz yönetimi tarafından seçildi",
  ],

  // The administration's screen
  "Istaknute na početnoj": [
    "Featured on the home page",
    "Hervorgehoben auf der Startseite",
    "المميزة على الصفحة الرئيسية",
    "Ana sayfada öne çıkanlar",
  ],
  "Istaknute djelatnosti bira samo administracija, najviše tri. Ne naplaćuje se, ne dolazi s članarinom i nije oznaka provjere.":
    [
      "Only the administration chooses featured businesses, at most three. It is not charged, does not come with a membership and is not a verification mark.",
      "Hervorgehobene Betriebe wählt nur die Verwaltung, höchstens drei. Es wird nicht berechnet, gehört zu keiner Mitgliedschaft und ist kein Prüfzeichen.",
      "لا تختار الأنشطة التجارية المميزة إلا الإدارة، ثلاثة على الأكثر. لا تُحتسب عليها رسوم ولا تأتي مع أي عضوية وليست علامة تحقق.",
      "Öne çıkan işletmeleri yalnızca yönetim seçer, en fazla üç tane. Ücretlendirilmez, bir üyelikle gelmez ve bir doğrulama işareti değildir.",
    ],
  "Na početnoj": ["On the home page", "Auf der Startseite", "على الصفحة الرئيسية", "Ana sayfada"],
  "Nijedna djelatnost nije istaknuta.": [
    "No business is featured.",
    "Kein Betrieb ist hervorgehoben.",
    "لا يوجد نشاط تجاري مميز.",
    "Öne çıkan bir işletme yok.",
  ],
  "Bez kategorije": ["No category", "Ohne Kategorie", "بلا فئة", "Kategorisiz"],
  "Nije javna": ["Not public", "Nicht öffentlich", "غير عام", "Herkese açık değil"],
  "Pomjeri gore: {title}": [
    "Move up: {title}",
    "Nach oben: {title}",
    "نقل للأعلى: {title}",
    "Yukarı taşı: {title}",
  ],
  "Pomjeri dolje: {title}": [
    "Move down: {title}",
    "Nach unten: {title}",
    "نقل للأسفل: {title}",
    "Aşağı taşı: {title}",
  ],
  "Ukloni s početne: {title}": [
    "Remove from the home page: {title}",
    "Von der Startseite entfernen: {title}",
    "إزالة من الصفحة الرئيسية: {title}",
    "Ana sayfadan kaldır: {title}",
  ],
  "Na početnoj mogu stajati najviše tri djelatnosti.": [
    "At most three businesses can be on the home page.",
    "Auf der Startseite können höchstens drei Betriebe stehen.",
    "يمكن أن تظهر ثلاثة أنشطة تجارية على الأكثر على الصفحة الرئيسية.",
    "Ana sayfada en fazla üç işletme yer alabilir.",
  ],
  "Zalijepi link profila djelatnosti ili njen ID. Mora biti objavljena.": [
    "Paste the link to the business profile or its ID. It must be published.",
    "Füge den Link zum Profil des Betriebs oder seine ID ein. Er muss veröffentlicht sein.",
    "الصق رابط ملف النشاط التجاري أو معرّفه. يجب أن يكون منشورًا.",
    "İşletme profilinin bağlantısını ya da kimliğini yapıştır. Yayımlanmış olmalı.",
  ],
  "Pronađi objavljenu djelatnost": [
    "Find a published business",
    "Veröffentlichten Betrieb finden",
    "ابحث عن نشاط تجاري منشور",
    "Yayımlanmış bir işletme bul",
  ],
  "Naziv ili mjesto": ["Name or place", "Name oder Ort", "الاسم أو المكان", "Ad ya da yer"],
  "Dodaj: {title}": ["Add: {title}", "Hinzufügen: {title}", "إضافة: {title}", "Ekle: {title}"],
  "Nema objavljenih djelatnosti za tu pretragu.": [
    "No published businesses match that search.",
    "Keine veröffentlichten Betriebe für diese Suche.",
    "لا توجد أنشطة تجارية منشورة تطابق هذا البحث.",
    "Bu aramaya uyan yayımlanmış işletme yok.",
  ],
  "Djelatnost je dodana.": [
    "The business was added.",
    "Der Betrieb wurde hinzugefügt.",
    "تمت إضافة النشاط التجاري.",
    "İşletme eklendi.",
  ],
  "Djelatnost je uklonjena s početne.": [
    "The business was removed from the home page.",
    "Der Betrieb wurde von der Startseite entfernt.",
    "تمت إزالة النشاط التجاري من الصفحة الرئيسية.",
    "İşletme ana sayfadan kaldırıldı.",
  ],
  "Redoslijed je sačuvan.": [
    "The order was saved.",
    "Die Reihenfolge wurde gespeichert.",
    "تم حفظ الترتيب.",
    "Sıra kaydedildi.",
  ],
  "Ta djelatnost je već istaknuta.": [
    "That business is already featured.",
    "Dieser Betrieb ist bereits hervorgehoben.",
    "هذا النشاط التجاري مميز بالفعل.",
    "Bu işletme zaten öne çıkarılmış.",
  ],
  "Ta djelatnost nije objavljena ili ne postoji.": [
    "That business is not published or does not exist.",
    "Dieser Betrieb ist nicht veröffentlicht oder existiert nicht.",
    "هذا النشاط التجاري غير منشور أو غير موجود.",
    "Bu işletme yayımlanmamış ya da mevcut değil.",
  ],
  "Izmjena nije sačuvana. Pokušaj ponovo.": [
    "The change was not saved. Try again.",
    "Die Änderung wurde nicht gespeichert. Versuche es erneut.",
    "لم يتم حفظ التغيير. حاول مرة أخرى.",
    "Değişiklik kaydedilmedi. Tekrar dene.",
  ],
};
