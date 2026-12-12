import type { Messages } from "./types";

// "Novosti u aplikaciji" (migration 0097, the owner's "ok radi" of 2026-12-12): the line over an
// announcement in the person's sheet, and the administration's screen under Sadržaj. The
// announcement itself is the administration's own text and is not in the catalogue.
export const appNews: Messages = {
  // The person's sheet
  "Novo u AhiBizzu": ["New in AhiBizz", "Neu bei AhiBizz", "جديد في AhiBizz", "AhiBizz'de yeni"],

  // The administration's list
  "Novosti u aplikaciji": [
    "News in the app",
    "Neuigkeiten in der App",
    "جديد التطبيق",
    "Uygulamadaki yenilikler",
  ],
  "Kratka najava koju prijavljena osoba vidi jednom, kad otvori aplikaciju. Ne šalje se emailom ni kao obavijest.":
    [
      "A short announcement that a signed-in person sees once, when she opens the app. It is not sent by email or as a notification.",
      "Eine kurze Ankündigung, die eine angemeldete Person einmal sieht, wenn sie die App öffnet. Sie wird weder per E-Mail noch als Mitteilung verschickt.",
      "إعلان قصير يراه الشخص المسجّل دخوله مرة واحدة عند فتح التطبيق. لا يُرسل بالبريد الإلكتروني ولا كإشعار.",
      "Oturum açmış kişinin uygulamayı açtığında bir kez gördüğü kısa bir duyuru. E-postayla ya da bildirim olarak gönderilmez.",
    ],
  "Nova najava": ["New announcement", "Neue Ankündigung", "إعلان جديد", "Yeni duyuru"],
  "Još nema najava.": [
    "There are no announcements yet.",
    "Noch keine Ankündigungen.",
    "لا توجد إعلانات بعد.",
    "Henüz duyuru yok.",
  ],
  "Napiši prvu najavu. Dok je ne objaviš, niko je ne vidi.": [
    "Write the first announcement. Nobody sees it until you publish it.",
    "Schreib die erste Ankündigung. Bis du sie veröffentlichst, sieht sie niemand.",
    "اكتب أول إعلان. لا يراه أحد حتى تنشره.",
    "İlk duyuruyu yaz. Yayımlayana kadar kimse görmez.",
  ],
  Najave: ["Announcements", "Ankündigungen", "الإعلانات", "Duyurular"],
  Najava: ["Announcement", "Ankündigung", "الإعلان", "Duyuru"],
  "Prikazuj do": ["Show until", "Anzeigen bis", "العرض حتى", "Şu tarihe kadar göster"],
  Isteklo: ["Expired", "Abgelaufen", "منتهٍ", "Süresi doldu"],

  // What the page says after an action
  "Najava je objavljena. Prijavljene osobe je vide kad otvore aplikaciju.": [
    "The announcement is published. Signed-in people see it when they open the app.",
    "Die Ankündigung ist veröffentlicht. Angemeldete Personen sehen sie, wenn sie die App öffnen.",
    "نُشر الإعلان. يراه الأشخاص المسجّل دخولهم عند فتح التطبيق.",
    "Duyuru yayımlandı. Oturum açmış kişiler uygulamayı açtıklarında görür.",
  ],
  "Najava je povučena i više se ne prikazuje.": [
    "The announcement is withdrawn and is no longer shown.",
    "Die Ankündigung ist zurückgezogen und wird nicht mehr angezeigt.",
    "سُحب الإعلان ولم يعد يُعرض.",
    "Duyuru geri çekildi ve artık gösterilmiyor.",
  ],
  "Nacrt je obrisan.": [
    "The draft is deleted.",
    "Der Entwurf ist gelöscht.",
    "حُذفت المسودة.",
    "Taslak silindi.",
  ],
  "Najava je u međuvremenu izmijenjena. Pogledaj je i pokušaj ponovo.": [
    "The announcement was changed in the meantime. Look at it and try again.",
    "Die Ankündigung wurde inzwischen geändert. Sieh sie dir an und versuch es noch einmal.",
    "عُدّل الإعلان في هذه الأثناء. راجعه وحاول مرة أخرى.",
    "Duyuru bu arada değiştirildi. Göz at ve yeniden dene.",
  ],
  "Djelatnost ili članak na koji dugme vodi ne postoji.": [
    "The business or article the button leads to does not exist.",
    "Der Betrieb oder Artikel, zu dem die Schaltfläche führt, existiert nicht.",
    "النشاط التجاري أو المقالة التي يقود إليها الزر غير موجودة.",
    "Düğmenin götürdüğü işletme ya da makale yok.",
  ],
  "Datum „Prikazuj do” je već prošao. Promijeni ga ili ukloni, pa objavi.": [
    "The “Show until” date has already passed. Change or remove it, then publish.",
    "Das Datum „Anzeigen bis“ ist bereits vorbei. Ändere oder entferne es und veröffentliche dann.",
    "تاريخ «العرض حتى» قد مضى. غيّره أو احذفه ثم انشر.",
    "“Şu tarihe kadar göster” tarihi geçmiş. Değiştir ya da kaldır, sonra yayımla.",
  ],
  "Ta radnja više nije moguća za ovu najavu.": [
    "That action is no longer possible for this announcement.",
    "Diese Aktion ist für diese Ankündigung nicht mehr möglich.",
    "لم يعد هذا الإجراء ممكنًا لهذا الإعلان.",
    "Bu işlem bu duyuru için artık mümkün değil.",
  ],

  // One announcement
  "Objavljeno {datum}. Izmjena se ne prikazuje ponovo osobama koje su najavu već zatvorile.": [
    "Published {datum}. A change is not shown again to people who have already closed the announcement.",
    "Veröffentlicht am {datum}. Eine Änderung wird Personen, die die Ankündigung schon geschlossen haben, nicht erneut angezeigt.",
    "نُشر في {datum}. لا يُعرض التعديل مجددًا على من أغلق الإعلان من قبل.",
    "{datum} tarihinde yayımlandı. Değişiklik, duyuruyu daha önce kapatmış kişilere yeniden gösterilmez.",
  ],
  "Datum „Prikazuj do” je prošao, pa se najava više ne prikazuje.": [
    "The “Show until” date has passed, so the announcement is no longer shown.",
    "Das Datum „Anzeigen bis“ ist vorbei, deshalb wird die Ankündigung nicht mehr angezeigt.",
    "مضى تاريخ «العرض حتى»، لذلك لم يعد الإعلان يُعرض.",
    "“Şu tarihe kadar göster” tarihi geçti, bu yüzden duyuru artık gösterilmiyor.",
  ],
  "Povučeno {datum}. Povučena najava se više ne mijenja i ne objavljuje.": [
    "Withdrawn {datum}. A withdrawn announcement is no longer changed or published.",
    "Zurückgezogen am {datum}. Eine zurückgezogene Ankündigung wird nicht mehr geändert oder veröffentlicht.",
    "سُحب في {datum}. الإعلان المسحوب لا يُعدَّل ولا يُنشر بعد ذلك.",
    "{datum} tarihinde geri çekildi. Geri çekilen duyuru artık değiştirilmez ve yayımlanmaz.",
  ],
  "Nacrt vidi samo administracija. Objavljenu najavu svaka prijavljena osoba vidi jednom, kad otvori aplikaciju.":
    [
      "Only the administration sees a draft. Every signed-in person sees a published announcement once, when she opens the app.",
      "Einen Entwurf sieht nur die Verwaltung. Eine veröffentlichte Ankündigung sieht jede angemeldete Person einmal, wenn sie die App öffnet.",
      "المسودة لا تراها إلا الإدارة. أما الإعلان المنشور فيراه كل شخص مسجّل دخوله مرة واحدة عند فتح التطبيق.",
      "Taslağı yalnızca yönetim görür. Yayımlanan duyuruyu oturum açmış herkes uygulamayı açtığında bir kez görür.",
    ],
  "Kratko i jasno, najviše {max} znakova. Upisano: {n}": [
    "Short and clear, at most {max} characters. Entered: {n}",
    "Kurz und klar, höchstens {max} Zeichen. Eingegeben: {n}",
    "قصير وواضح، {max} حرف على الأكثر. المُدخل: {n}",
    "Kısa ve net, en çok {max} karakter. Girilen: {n}",
  ],
  "Neobavezno. Dugme vodi samo na stranicu u aplikaciji, nikad na drugu adresu.": [
    "Optional. The button leads only to a page in the app, never to another address.",
    "Optional. Die Schaltfläche führt nur zu einer Seite in der App, nie zu einer anderen Adresse.",
    "اختياري. يقود الزر إلى صفحة داخل التطبيق فقط، لا إلى عنوان آخر أبدًا.",
    "İsteğe bağlı. Düğme yalnızca uygulamadaki bir sayfaya götürür, asla başka bir adrese değil.",
  ],
  "Kuda vodi dugme": [
    "Where the button leads",
    "Wohin die Schaltfläche führt",
    "إلى أين يقود الزر",
    "Düğme nereye götürür",
  ],
  "Bez dugmeta": ["No button", "Ohne Schaltfläche", "بلا زر", "Düğme yok"],
  "Jedna djelatnost ili članak": [
    "One business or article",
    "Ein Betrieb oder Artikel",
    "نشاط تجاري واحد أو مقالة",
    "Bir işletme ya da makale",
  ],
  "Link djelatnosti ili članka": [
    "Link to the business or article",
    "Link zum Betrieb oder Artikel",
    "رابط النشاط التجاري أو المقالة",
    "İşletme ya da makale bağlantısı",
  ],
  "Zalijepi link profila djelatnosti ili članka s bloga, kako stoji u aplikaciji.": [
    "Paste the link to the business profile or the blog article, as it stands in the app.",
    "Füge den Link zum Profil des Betriebs oder zum Blogartikel ein, so wie er in der App steht.",
    "الصق رابط ملف النشاط التجاري أو مقالة المدونة كما هو في التطبيق.",
    "İşletme profilinin ya da blog makalesinin bağlantısını uygulamada göründüğü gibi yapıştır.",
  ],
  "Neobavezno: posljednji dan prikazivanja, po vremenu u Sarajevu. Bez datuma najava stoji dok je ne povučeš.":
    [
      "Optional: the last day it is shown, by Sarajevo time. Without a date the announcement stays until you withdraw it.",
      "Optional: der letzte Tag der Anzeige, nach Sarajevoer Zeit. Ohne Datum bleibt die Ankündigung, bis du sie zurückziehst.",
      "اختياري: آخر يوم للعرض بتوقيت سراييفو. من دون تاريخ يبقى الإعلان حتى تسحبه.",
      "İsteğe bağlı: gösterimin son günü, Saraybosna saatine göre. Tarih yoksa duyuru sen geri çekene kadar kalır.",
    ],
  "Neobavezno. Ko nema prijevod na svom jeziku, čita bosanski tekst.": [
    "Optional. Whoever has no translation in their language reads the Bosnian text.",
    "Optional. Wer keine Übersetzung in der eigenen Sprache hat, liest den bosnischen Text.",
    "اختياري. من لا تتوفر له ترجمة بلغته يقرأ النص البوسني.",
    "İsteğe bağlı. Kendi dilinde çevirisi olmayan kişi Boşnakça metni okur.",
  ],
  Upisan: ["Entered", "Eingetragen", "مُدخلة", "Girildi"],
  "Pregled najave": [
    "Preview the announcement",
    "Vorschau der Ankündigung",
    "معاينة الإعلان",
    "Duyuru önizlemesi",
  ],
  "Objavi najavu": [
    "Publish the announcement",
    "Ankündigung veröffentlichen",
    "انشر الإعلان",
    "Duyuruyu yayımla",
  ],
  "Povuci najavu": [
    "Withdraw the announcement",
    "Ankündigung zurückziehen",
    "اسحب الإعلان",
    "Duyuruyu geri çek",
  ],
  "Obriši nacrt": ["Delete the draft", "Entwurf löschen", "احذف المسودة", "Taslağı sil"],
  "Objaviti najavu?": [
    "Publish the announcement?",
    "Ankündigung veröffentlichen?",
    "هل تنشر الإعلان؟",
    "Duyuru yayımlansın mı?",
  ],
  "Od objave je svaka prijavljena osoba vidi jednom, kad otvori aplikaciju. Objavljenu najavu možeš izmijeniti ili povući, ali je ne možeš vratiti u nacrt.":
    [
      "Once published, every signed-in person sees it once, when she opens the app. You can change or withdraw a published announcement, but you cannot turn it back into a draft.",
      "Ab der Veröffentlichung sieht sie jede angemeldete Person einmal, wenn sie die App öffnet. Eine veröffentlichte Ankündigung kannst du ändern oder zurückziehen, aber nicht wieder zum Entwurf machen.",
      "بعد النشر يراه كل شخص مسجّل دخوله مرة واحدة عند فتح التطبيق. يمكنك تعديل الإعلان المنشور أو سحبه، لكن لا يمكنك إعادته مسودة.",
      "Yayımlandıktan sonra oturum açmış herkes uygulamayı açtığında bir kez görür. Yayımlanan duyuruyu değiştirebilir ya da geri çekebilirsin, ama yeniden taslağa çeviremezsin.",
    ],
  "Povući najavu?": [
    "Withdraw the announcement?",
    "Ankündigung zurückziehen?",
    "هل تسحب الإعلان؟",
    "Duyuru geri çekilsin mi?",
  ],
  "Najava se odmah prestaje prikazivati. Povučena najava ostaje na spisku i ne može se ponovo objaviti.":
    [
      "The announcement stops being shown at once. A withdrawn announcement stays in the list and cannot be published again.",
      "Die Ankündigung wird sofort nicht mehr angezeigt. Eine zurückgezogene Ankündigung bleibt in der Liste und kann nicht erneut veröffentlicht werden.",
      "يتوقف عرض الإعلان فورًا. يبقى الإعلان المسحوب في القائمة ولا يمكن نشره من جديد.",
      "Duyurunun gösterimi hemen durur. Geri çekilen duyuru listede kalır ve yeniden yayımlanamaz.",
    ],
  "Obrisati nacrt?": [
    "Delete the draft?",
    "Entwurf löschen?",
    "هل تحذف المسودة؟",
    "Taslak silinsin mi?",
  ],
  "Nacrt se briše trajno, zajedno s prijevodima.": [
    "The draft is deleted for good, together with its translations.",
    "Der Entwurf wird endgültig gelöscht, zusammen mit den Übersetzungen.",
    "تُحذف المسودة نهائيًا مع ترجماتها.",
    "Taslak, çevirileriyle birlikte kalıcı olarak silinir.",
  ],

  // The preview
  "Na ovom jeziku nema prijevoda, pa osoba čita bosanski tekst.": [
    "There is no translation in this language, so the person reads the Bosnian text.",
    "In dieser Sprache gibt es keine Übersetzung, deshalb liest die Person den bosnischen Text.",
    "لا توجد ترجمة بهذه اللغة، لذلك يقرأ الشخص النص البوسني.",
    "Bu dilde çeviri yok, bu yüzden kişi Boşnakça metni okur.",
  ],
  "Ovako najavu vidi osoba na izabranom jeziku.": [
    "This is how a person sees the announcement in the chosen language.",
    "So sieht eine Person die Ankündigung in der gewählten Sprache.",
    "هكذا يرى الشخص الإعلان باللغة المختارة.",
    "Kişi duyuruyu seçilen dilde böyle görür.",
  ],
  "Pregled ništa ne objavljuje.": [
    "The preview publishes nothing.",
    "Die Vorschau veröffentlicht nichts.",
    "المعاينة لا تنشر شيئًا.",
    "Önizleme hiçbir şey yayımlamaz.",
  ],
  "Dugme vodi na:": [
    "The button leads to:",
    "Die Schaltfläche führt zu:",
    "يقود الزر إلى:",
    "Düğme şuraya götürür:",
  ],
};
