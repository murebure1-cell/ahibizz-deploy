import type { Messages } from "./types";

// The home's sponsored banner (migration 0074): the button on the home page and the
// administration's screen "Reklamni baner". Set by the administration alone, never charged.
export const homeBanner: Messages = {
  // The home page
  "Pošalji upit": ["Send an enquiry", "Anfrage senden", "أرسل استفسارًا", "Talep gönder"],

  // The administration's screen
  "Reklamni baner": ["Advertising banner", "Werbebanner", "اللافتة الإعلانية", "Reklam afişi"],
  "Baner na početnoj postavlja samo administracija. Ne naplaćuje se i ne dolazi s članarinom.": [
    "Only the administration sets the banner on the home page. It is not charged and does not come with a membership.",
    "Das Banner auf der Startseite setzt nur die Verwaltung. Es wird nicht berechnet und gehört zu keiner Mitgliedschaft.",
    "لا تضع اللافتة على الصفحة الرئيسية إلا الإدارة. لا تُحتسب عليها رسوم ولا تأتي مع أي عضوية.",
    "Ana sayfadaki afişi yalnızca yönetim belirler. Ücretlendirilmez ve bir üyelikle gelmez.",
  ],
  Baneri: ["Banners", "Banner", "اللافتات", "Afişler"],
  "Novi baner": ["New banner", "Neues Banner", "لافتة جديدة", "Yeni afiş"],
  "Izmjena banera": ["Edit banner", "Banner bearbeiten", "تعديل اللافتة", "Afişi düzenle"],
  "Ili link": ["Or a link", "Oder ein Link", "أو رابط", "Ya da bir bağlantı"],
  "Zalijepi link profila djelatnosti ili njen ID. Bez djelatnosti upiši link: stranicu AhiBizza (/mapa) ili https adresu.":
    [
      "Paste the link to the business profile or its ID. Without a business, enter a link: an AhiBizz page (/mapa) or an https address.",
      "Füge den Link zum Profil des Betriebs oder seine ID ein. Ohne Betrieb gib einen Link an: eine AhiBizz-Seite (/mapa) oder eine https-Adresse.",
      "الصق رابط ملف النشاط التجاري أو معرّفه. ومن دون نشاط تجاري أدخل رابطًا: صفحة في AhiBizz ‏(/mapa) أو عنوان https.",
      "İşletme profilinin bağlantısını ya da kimliğini yapıştır. İşletme yoksa bir bağlantı yaz: bir AhiBizz sayfası (/mapa) ya da bir https adresi.",
    ],
  Naslov: ["Title", "Titel", "العنوان", "Başlık"],
  Podnaslov: ["Subtitle", "Untertitel", "العنوان الفرعي", "Alt başlık"],
  "Tekst dugmeta": ["Button text", "Text der Schaltfläche", "نص الزر", "Düğme metni"],
  "Vrijeme u Sarajevu. Bez kraja baner stoji dok ga ne isključiš.": [
    "Sarajevo time. Without an end, the banner stays until you switch it off.",
    "Zeit in Sarajevo. Ohne Ende bleibt das Banner, bis du es ausschaltest.",
    "بتوقيت سراييفو. من دون نهاية تبقى اللافتة حتى توقفها.",
    "Saraybosna saati. Bitiş olmadan afiş, sen kapatana kadar kalır.",
  ],
  Redoslijed: ["Order", "Reihenfolge", "الترتيب", "Sıra"],
  "Kad ih stoji više, na početnoj je onaj s manjim brojem.": [
    "When there are several, the home page shows the one with the lower number.",
    "Gibt es mehrere, zeigt die Startseite das mit der kleineren Zahl.",
    "عند وجود أكثر من لافتة تعرض الصفحة الرئيسية صاحبة الرقم الأصغر.",
    "Birden fazla olduğunda ana sayfada numarası küçük olan görünür.",
  ],
  Slika: ["Image", "Bild", "الصورة", "Görsel"],
  "JPG, PNG ili WebP, do 900 KB. Široka slika.": [
    "JPG, PNG or WebP, up to 900 KB. A wide image.",
    "JPG, PNG oder WebP, bis 900 KB. Ein breites Bild.",
    "JPG أو PNG أو WebP، حتى 900 كيلوبايت. صورة عريضة.",
    "JPG, PNG ya da WebP, en fazla 900 KB. Geniş bir görsel.",
  ],
  "Ukloni sliku": ["Remove image", "Bild entfernen", "إزالة الصورة", "Görseli kaldır"],
  Uključen: ["On", "Eingeschaltet", "مفعّلة", "Açık"],
  "Isključi baner": ["Switch off banner", "Banner ausschalten", "إيقاف اللافتة", "Afişi kapat"],
  "Obriši baner": ["Delete banner", "Banner löschen", "حذف اللافتة", "Afişi sil"],
  "Brisanje je trajno: baner i slika nestaju i ne mogu se vratiti.": [
    "Deleting is permanent: the banner and its image are gone and cannot be restored.",
    "Das Löschen ist endgültig: Banner und Bild verschwinden und lassen sich nicht wiederherstellen.",
    "الحذف نهائي: تختفي اللافتة وصورتها ولا يمكن استعادتهما.",
    "Silme kalıcıdır: afiş ve görseli kaybolur ve geri getirilemez.",
  ],
  "Potvrđujem trajno brisanje ovog banera.": [
    "I confirm permanently deleting this banner.",
    "Ich bestätige das endgültige Löschen dieses Banners.",
    "أؤكد الحذف النهائي لهذه اللافتة.",
    "Bu afişin kalıcı olarak silinmesini onaylıyorum.",
  ],
  "Trajno obriši baner": [
    "Delete banner permanently",
    "Banner endgültig löschen",
    "حذف اللافتة نهائيًا",
    "Afişi kalıcı olarak sil",
  ],

  // States of a banner
  Uživo: ["Live", "Live", "معروضة الآن", "Yayında"],
  Zakazan: ["Scheduled", "Geplant", "مجدولة", "Planlandı"],
  Istekao: ["Ended", "Abgelaufen", "انتهت", "Süresi doldu"],
  Isključen: ["Off", "Ausgeschaltet", "متوقفة", "Kapalı"],

  // What the screen says after an action
  "Baner je isključen.": [
    "The banner is switched off.",
    "Das Banner ist ausgeschaltet.",
    "تم إيقاف اللافتة.",
    "Afiş kapatıldı.",
  ],
  "Baner je obrisan.": [
    "The banner is deleted.",
    "Das Banner ist gelöscht.",
    "تم حذف اللافتة.",
    "Afiş silindi.",
  ],
  "Ta djelatnost ne postoji ili je obrisana.": [
    "That business does not exist or has been deleted.",
    "Dieser Betrieb existiert nicht oder wurde gelöscht.",
    "هذا النشاط التجاري غير موجود أو تم حذفه.",
    "Bu işletme yok ya da silinmiş.",
  ],
  "Slika nije prihvaćena. Pošalji JPG, PNG ili WebP do 900 KB.": [
    "The image was not accepted. Send a JPG, PNG or WebP up to 900 KB.",
    "Das Bild wurde nicht angenommen. Sende ein JPG, PNG oder WebP bis 900 KB.",
    "لم تُقبل الصورة. أرسل JPG أو PNG أو WebP حتى 900 كيلوبايت.",
    "Görsel kabul edilmedi. En fazla 900 KB JPG, PNG ya da WebP gönder.",
  ],
  "Izmjena nije sačuvana. Provjeri polja i pokušaj ponovo.": [
    "The change was not saved. Check the fields and try again.",
    "Die Änderung wurde nicht gespeichert. Prüfe die Felder und versuche es erneut.",
    "لم يُحفظ التعديل. تحقّق من الحقول وحاول مجددًا.",
    "Değişiklik kaydedilmedi. Alanları kontrol edip yeniden dene.",
  ],
  "Baner je u međuvremenu izmijenjen. Pogledaj ga i sačuvaj ponovo.": [
    "The banner was changed in the meantime. Look at it and save again.",
    "Das Banner wurde inzwischen geändert. Sieh es dir an und speichere erneut.",
    "عُدّلت اللافتة في هذه الأثناء. راجعها واحفظ مجددًا.",
    "Afiş bu arada değiştirildi. Ona bak ve yeniden kaydet.",
  ],
  "Djelatnost ili link": [
    "Business or link",
    "Betrieb oder Link",
    "النشاط التجاري أو الرابط",
    "İşletme ya da bağlantı",
  ],
};
