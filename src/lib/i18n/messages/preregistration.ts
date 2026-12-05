import type { Messages } from "./types";

// Pre-registrations: the administration's screen for the import of a prepared file, the one
// e-mail to the people it brought in, and erasing one of them on request. The e-mail itself is
// written in Bosnian only, like the other messages the app sends.
export const preregistration: Messages = {
  // The screen and its way in
  Pretprijave: ["Pre-registrations", "Voranmeldungen", "التسجيلات المسبقة", "Ön kayıtlar"],
  "Administracija trenutno nije dostupna.": [
    "The administration is not available right now.",
    "Die Verwaltung ist derzeit nicht verfügbar.",
    "الإدارة غير متاحة حاليًا.",
    "Yönetim şu anda kullanılamıyor.",
  ],
  "Svaka osoba iz datoteke dobija nalog i svoju djelatnost kao nacrt. Ništa se ne objavljuje i niko ne ulazi prije otvaranja.":
    [
      "Each person in the file gets an account and their business as a draft. Nothing is published and nobody enters before the opening.",
      "Jede Person aus der Datei erhält ein Konto und ihren Betrieb als Entwurf. Nichts wird veröffentlicht und niemand kommt vor der Eröffnung hinein.",
      "يحصل كل شخص في الملف على حساب وعلى نشاطه التجاري كمسودة. لا يُنشر شيء ولا يدخل أحد قبل الافتتاح.",
      "Dosyadaki her kişi bir hesap ve işletmesini taslak olarak alır. Hiçbir şey yayımlanmaz ve açılıştan önce kimse giremez.",
    ],

  // The file and its problems
  "1. Uvoz": ["1. Import", "1. Import", "1. الاستيراد", "1. İçe aktarma"],
  "Pripremljena JSON datoteka": [
    "Prepared JSON file",
    "Vorbereitete JSON-Datei",
    "ملف JSON المُعدّ",
    "Hazırlanmış JSON dosyası",
  ],
  "Provjeravamo datoteku…": [
    "Checking the file…",
    "Datei wird geprüft…",
    "جارٍ فحص الملف…",
    "Dosya kontrol ediliyor…",
  ],
  "Datoteka nije prihvaćena. Ništa nije upisano.": [
    "The file was not accepted. Nothing was written.",
    "Die Datei wurde nicht angenommen. Es wurde nichts gespeichert.",
    "لم يُقبل الملف. لم يُكتب أي شيء.",
    "Dosya kabul edilmedi. Hiçbir şey yazılmadı.",
  ],
  "Zapis {number}:": [
    "Record {number}:",
    "Eintrag {number}:",
    "السجل {number}:",
    "Kayıt {number}:",
  ],
  "Datoteka je veća od 12 MB.": [
    "The file is larger than 12 MB.",
    "Die Datei ist größer als 12 MB.",
    "الملف أكبر من 12 ميغابايت.",
    "Dosya 12 MB'tan büyük.",
  ],
  "Ovo nije pripremljena datoteka pretprijava.": [
    "This is not a prepared pre-registration file.",
    "Das ist keine vorbereitete Datei mit Voranmeldungen.",
    "هذا ليس ملف تسجيلات مسبقة مُعدًّا.",
    "Bu, hazırlanmış bir ön kayıt dosyası değil.",
  ],
  "Zapis nema očekivana polja.": [
    "The record does not have the expected fields.",
    "Der Eintrag hat nicht die erwarteten Felder.",
    "السجل لا يحتوي على الحقول المتوقعة.",
    "Kayıtta beklenen alanlar yok.",
  ],
  "Polje nije ispravno.": [
    "The field is not valid.",
    "Das Feld ist nicht gültig.",
    "الحقل غير صحيح.",
    "Alan geçerli değil.",
  ],
  "Logo nije ispravna slika.": [
    "The logo is not a valid image.",
    "Das Logo ist kein gültiges Bild.",
    "الشعار ليس صورة صالحة.",
    "Logo geçerli bir görsel değil.",
  ],
  "Isti zapis stoji dvaput.": [
    "The same record appears twice.",
    "Derselbe Eintrag steht zweimal da.",
    "السجل نفسه مكرر مرتين.",
    "Aynı kayıt iki kez yer alıyor.",
  ],
  "Ista email adresa stoji s drugim imenom ili drugom odlukom o obavijesti.": [
    "The same email address appears with a different name or a different decision about the notice.",
    "Dieselbe E-Mail-Adresse steht mit einem anderen Namen oder einer anderen Entscheidung zur Benachrichtigung da.",
    "عنوان البريد الإلكتروني نفسه مذكور باسم آخر أو بقرار آخر بشأن الإشعار.",
    "Aynı e-posta adresi başka bir adla veya bildirim hakkında başka bir kararla yer alıyor.",
  ],
  "Ista osoba ima dvije djelatnosti istog naziva.": [
    "The same person has two businesses with the same name.",
    "Dieselbe Person hat zwei Betriebe mit demselben Namen.",
    "الشخص نفسه لديه نشاطان تجاريان بالاسم نفسه.",
    "Aynı kişinin aynı adda iki işletmesi var.",
  ],
  "Nalog s ovom adresom je suspendovan.": [
    "The account with this address is suspended.",
    "Das Konto mit dieser Adresse ist gesperrt.",
    "الحساب بهذا العنوان موقوف.",
    "Bu adresli hesap askıya alınmış.",
  ],
  "Ova adresa pripada administraciji.": [
    "This address belongs to the administration.",
    "Diese Adresse gehört der Verwaltung.",
    "هذا العنوان يخص الإدارة.",
    "Bu adres yönetime ait.",
  ],
  "Nalog s ovom adresom već postoji, a adresa nije potvrđena. Osoba je prvo potvrđuje, ili zapis izostavi iz datoteke.":
    [
      "An account with this address already exists and the address is not confirmed. The person confirms it first, or leave the record out of the file.",
      "Ein Konto mit dieser Adresse besteht bereits, und die Adresse ist nicht bestätigt. Die Person bestätigt sie zuerst, oder lass den Eintrag aus der Datei weg.",
      "يوجد حساب بهذا العنوان والعنوان غير مؤكَّد. يؤكّده الشخص أولًا، أو احذف السجل من الملف.",
      "Bu adresle bir hesap zaten var ve adres doğrulanmamış. Önce kişi adresi doğrular ya da kaydı dosyadan çıkar.",
    ],
  "Ovaj zapis je već uvezen na drugu email adresu.": [
    "This record was already imported to a different email address.",
    "Dieser Eintrag wurde bereits auf eine andere E-Mail-Adresse importiert.",
    "هذا السجل استُورد من قبل إلى عنوان بريد إلكتروني آخر.",
    "Bu kayıt daha önce başka bir e-posta adresine aktarıldı.",
  ],
  "Kategorija se ne može jednoznačno odrediti.": [
    "The category cannot be determined unambiguously.",
    "Die Kategorie lässt sich nicht eindeutig bestimmen.",
    "لا يمكن تحديد الفئة بشكل قاطع.",
    "Kategori kesin olarak belirlenemiyor.",
  ],
  "Logo se ne može obraditi.": [
    "The logo cannot be processed.",
    "Das Logo kann nicht verarbeitet werden.",
    "تعذّرت معالجة الشعار.",
    "Logo işlenemiyor.",
  ],

  // The dry run
  "Uvoz nije moguć dok se označeni zapisi ne isprave. Ništa nije upisano.": [
    "The import is not possible until the marked records are corrected. Nothing was written.",
    "Der Import ist erst möglich, wenn die markierten Einträge korrigiert sind. Es wurde nichts gespeichert.",
    "الاستيراد غير ممكن حتى تُصحَّح السجلات المحددة. لم يُكتب أي شيء.",
    "İşaretli kayıtlar düzeltilene kadar içe aktarma yapılamaz. Hiçbir şey yazılmadı.",
  ],
  "Šta bi uvoz napravio": [
    "What the import would do",
    "Was der Import tun würde",
    "ما الذي سيفعله الاستيراد",
    "İçe aktarma ne yapardı",
  ],
  "Zapisa u datoteci": [
    "Records in the file",
    "Einträge in der Datei",
    "السجلات في الملف",
    "Dosyadaki kayıtlar",
  ],
  "Novi nalozi": ["New accounts", "Neue Konten", "حسابات جديدة", "Yeni hesaplar"],
  "Nove djelatnosti (nacrti)": [
    "New businesses (drafts)",
    "Neue Betriebe (Entwürfe)",
    "أنشطة تجارية جديدة (مسودات)",
    "Yeni işletmeler (taslaklar)",
  ],
  "Nove kategorije": ["New categories", "Neue Kategorien", "فئات جديدة", "Yeni kategoriler"],
  "Već uvezeno": ["Already imported", "Bereits importiert", "مستورد من قبل", "Zaten aktarıldı"],
  "Dobit će obavijest": [
    "Will get the notice",
    "Erhalten die Benachrichtigung",
    "سيتلقون الإشعار",
    "Bildirimi alacaklar",
  ],
  "Obavijest zadržana": [
    "Notice held back",
    "Benachrichtigung zurückgehalten",
    "الإشعار محجوز",
    "Bildirim bekletiliyor",
  ],
  Zapisi: ["Records", "Einträge", "السجلات", "Kayıtlar"],
  "Novi nalog i djelatnost": [
    "New account and business",
    "Neues Konto und neuer Betrieb",
    "حساب جديد ونشاط تجاري",
    "Yeni hesap ve işletme",
  ],
  "Djelatnost uz postojeći nalog": [
    "Business for an existing account",
    "Betrieb für ein bestehendes Konto",
    "نشاط تجاري لحساب موجود",
    "Mevcut hesaba işletme",
  ],
  "Nalog već ima ovu djelatnost": [
    "The account already has this business",
    "Das Konto hat diesen Betrieb bereits",
    "الحساب لديه هذا النشاط التجاري بالفعل",
    "Hesapta bu işletme zaten var",
  ],
  "Obrisano na zahtjev": [
    "Erased on request",
    "Auf Wunsch gelöscht",
    "حُذف بناءً على طلب",
    "İstek üzerine silindi",
  ],
  "Nova kategorija: {name}": [
    "New category: {name}",
    "Neue Kategorie: {name}",
    "فئة جديدة: {name}",
    "Yeni kategori: {name}",
  ],
  "Više djelatnosti nego što članarina dozvoljava": [
    "More businesses than the membership allows",
    "Mehr Betriebe, als die Mitgliedschaft erlaubt",
    "أنشطة تجارية أكثر مما تسمح به العضوية",
    "Üyeliğin izin verdiğinden fazla işletme",
  ],
  Problem: ["Problem", "Problem", "مشكلة", "Sorun"],
  "Preskače se": ["Skipped", "Wird übersprungen", "يُتخطى", "Atlanıyor"],
  Spremno: ["Ready", "Bereit", "جاهز", "Hazır"],

  // Running the import
  "Pokretanje uvoza": [
    "Starting the import",
    "Import starten",
    "بدء الاستيراد",
    "İçe aktarmayı başlatma",
  ],
  "Potvrđujem uvoz: {accounts} i {businesses}.": [
    "I confirm the import: {accounts} and {businesses}.",
    "Ich bestätige den Import: {accounts} und {businesses}.",
    "أؤكد الاستيراد: {accounts} و{businesses}.",
    "İçe aktarmayı onaylıyorum: {accounts} ve {businesses}.",
  ],
  "{count} novi nalog": [
    "{count} new {count|account|accounts}",
    "{count} {count|neues Konto|neue Konten}",
    "{count} {count|حساب جديد|حسابات جديدة}",
    "{count} yeni hesap",
  ],
  "{count} nova naloga": [
    "{count} new {count|account|accounts}",
    "{count} {count|neues Konto|neue Konten}",
    "{count} {count|حساب جديد|حسابات جديدة}",
    "{count} yeni hesap",
  ],
  "{count} novih naloga": [
    "{count} new {count|account|accounts}",
    "{count} {count|neues Konto|neue Konten}",
    "{count} {count|حساب جديد|حسابات جديدة}",
    "{count} yeni hesap",
  ],
  "{count} nacrt djelatnosti": [
    "{count} business {count|draft|drafts}",
    "{count} {count|Betriebsentwurf|Betriebsentwürfe}",
    "{count} {count|مسودة نشاط تجاري|مسودات أنشطة تجارية}",
    "{count} işletme taslağı",
  ],
  "{count} nacrta djelatnosti": [
    "{count} business {count|draft|drafts}",
    "{count} {count|Betriebsentwurf|Betriebsentwürfe}",
    "{count} {count|مسودة نشاط تجاري|مسودات أنشطة تجارية}",
    "{count} işletme taslağı",
  ],
  "Uvoz je u toku…": [
    "The import is running…",
    "Der Import läuft…",
    "الاستيراد جارٍ…",
    "İçe aktarma sürüyor…",
  ],
  "Pokreni uvoz": ["Start the import", "Import starten", "ابدأ الاستيراد", "İçe aktarmayı başlat"],
  "Uvoz ne šalje nijedan email.": [
    "The import sends no email.",
    "Der Import versendet keine E-Mail.",
    "الاستيراد لا يرسل أي بريد إلكتروني.",
    "İçe aktarma hiçbir e-posta göndermez.",
  ],
  "Uvoz je stao na zapisu {number}. Raniji zapisi su sačuvani; pokreni istu datoteku ponovo.": [
    "The import stopped at record {number}. Earlier records are saved; run the same file again.",
    "Der Import hat bei Eintrag {number} angehalten. Frühere Einträge sind gespeichert; starte dieselbe Datei erneut.",
    "توقف الاستيراد عند السجل {number}. السجلات السابقة محفوظة؛ شغّل الملف نفسه مرة أخرى.",
    "İçe aktarma {number}. kayıtta durdu. Önceki kayıtlar kaydedildi; aynı dosyayı yeniden çalıştır.",
  ],
  "Uvoz je završen.": [
    "The import is finished.",
    "Der Import ist abgeschlossen.",
    "اكتمل الاستيراد.",
    "İçe aktarma tamamlandı.",
  ],
  "Rezultat uvoza": [
    "Result of the import",
    "Ergebnis des Imports",
    "نتيجة الاستيراد",
    "İçe aktarma sonucu",
  ],
  "Napravljen nalog i djelatnost": [
    "Account and business created",
    "Konto und Betrieb angelegt",
    "أُنشئ الحساب والنشاط التجاري",
    "Hesap ve işletme oluşturuldu",
  ],
  "Djelatnost dodana postojećem nalogu": [
    "Business added to an existing account",
    "Betrieb einem bestehenden Konto hinzugefügt",
    "أُضيف النشاط التجاري إلى حساب موجود",
    "İşletme mevcut hesaba eklendi",
  ],
  "Nije upisano": ["Not written", "Nicht gespeichert", "لم يُكتب", "Yazılmadı"],
  "Nije obrađeno": ["Not processed", "Nicht verarbeitet", "لم يُعالَج", "İşlenmedi"],
  Upisano: ["Written", "Gespeichert", "كُتب", "Yazıldı"],
  Preskočeno: ["Skipped", "Übersprungen", "تم التخطي", "Atlandı"],

  // The e-mail to the people brought in
  "2. Obavijest pretprijavljenima": [
    "2. Notice to the pre-registered",
    "2. Benachrichtigung der Vorangemeldeten",
    "2. إشعار المسجلين مسبقًا",
    "2. Ön kayıtlılara bildirim",
  ],
  "Čekaju obavijest": [
    "Waiting for the notice",
    "Warten auf die Benachrichtigung",
    "بانتظار الإشعار",
    "Bildirimi bekleyenler",
  ],
  "Zadržano u datoteci": [
    "Held back in the file",
    "In der Datei zurückgehalten",
    "محجوز في الملف",
    "Dosyada bekletilenler",
  ],
  "Pogledaj email": ["See the email", "E-Mail ansehen", "عرض البريد الإلكتروني", "E-postayı gör"],
  "Slanje obavijesti": [
    "Sending the notice",
    "Benachrichtigung senden",
    "إرسال الإشعار",
    "Bildirimi gönderme",
  ],
  "Pošalji obavijest pretprijavljenima": [
    "Send the notice to the pre-registered",
    "Benachrichtigung an die Vorangemeldeten senden",
    "أرسل الإشعار إلى المسجلين مسبقًا",
    "Ön kayıtlılara bildirimi gönder",
  ],
  "Email će dobiti {count} osoba. Poslan email se ne može povući. Svaka osoba ga dobija jednom.": [
    "The email will go to {count} {count|person|people}. A sent email cannot be taken back. Each person gets it once.",
    "Die E-Mail geht an {count} {count|Person|Personen}. Eine gesendete E-Mail lässt sich nicht zurückholen. Jede Person erhält sie einmal.",
    "سيصل البريد الإلكتروني إلى {count} من الأشخاص. لا يمكن سحب بريد أُرسل. يتلقاه كل شخص مرة واحدة.",
    "E-posta {count} kişiye gidecek. Gönderilen e-posta geri alınamaz. Her kişi onu bir kez alır.",
  ],
  "Email će dobiti {count} osobe. Poslan email se ne može povući. Svaka osoba ga dobija jednom.": [
    "The email will go to {count} {count|person|people}. A sent email cannot be taken back. Each person gets it once.",
    "Die E-Mail geht an {count} {count|Person|Personen}. Eine gesendete E-Mail lässt sich nicht zurückholen. Jede Person erhält sie einmal.",
    "سيصل البريد الإلكتروني إلى {count} من الأشخاص. لا يمكن سحب بريد أُرسل. يتلقاه كل شخص مرة واحدة.",
    "E-posta {count} kişiye gidecek. Gönderilen e-posta geri alınamaz. Her kişi onu bir kez alır.",
  ],
  "Pošalji na {count} adresu": [
    "Send to {count} {count|address|addresses}",
    "An {count} {count|Adresse|Adressen} senden",
    "أرسل إلى {count} من العناوين",
    "{count} adrese gönder",
  ],
  "Pošalji na {count} adrese": [
    "Send to {count} {count|address|addresses}",
    "An {count} {count|Adresse|Adressen} senden",
    "أرسل إلى {count} من العناوين",
    "{count} adrese gönder",
  ],
  "Pošalji na {count} adresa": [
    "Send to {count} {count|address|addresses}",
    "An {count} {count|Adresse|Adressen} senden",
    "أرسل إلى {count} من العناوين",
    "{count} adrese gönder",
  ],
  "Poslano sada: {count}.": [
    "Sent now: {count}.",
    "Jetzt gesendet: {count}.",
    "أُرسل الآن: {count}.",
    "Şimdi gönderilen: {count}.",
  ],
  "Nije poslano: {count}. Pokušaj ponovo za nekoliko minuta.": [
    "Not sent: {count}. Try again in a few minutes.",
    "Nicht gesendet: {count}. Versuche es in einigen Minuten erneut.",
    "لم يُرسل: {count}. حاول مرة أخرى بعد بضع دقائق.",
    "Gönderilemeyen: {count}. Birkaç dakika sonra tekrar dene.",
  ],
  "Brojevi trenutno nisu dostupni.": [
    "The numbers are not available right now.",
    "Die Zahlen sind derzeit nicht verfügbar.",
    "الأرقام غير متاحة حاليًا.",
    "Sayılar şu anda kullanılamıyor.",
  ],
  "Broj primalaca se promijenio. Provjeri novi broj i potvrdi ponovo.": [
    "The number of recipients has changed. Check the new number and confirm again.",
    "Die Zahl der Empfänger hat sich geändert. Prüfe die neue Zahl und bestätige erneut.",
    "تغيّر عدد المستلمين. تحقق من العدد الجديد وأكّد مرة أخرى.",
    "Alıcı sayısı değişti. Yeni sayıyı kontrol et ve yeniden onayla.",
  ],
  "Aplikacija je otvorena, pa se ova obavijest više ne šalje.": [
    "The app is open, so this notice is no longer sent.",
    "Die App ist geöffnet, daher wird diese Benachrichtigung nicht mehr gesendet.",
    "التطبيق مفتوح، لذلك لم يعد هذا الإشعار يُرسل.",
    "Uygulama açık, bu yüzden bu bildirim artık gönderilmiyor.",
  ],

  // Erasing one person on request
  "Obriši pretprijavu na zahtjev": [
    "Erase a pre-registration on request",
    "Voranmeldung auf Wunsch löschen",
    "احذف تسجيلًا مسبقًا بناءً على طلب",
    "İstek üzerine ön kaydı sil",
  ],
  "Za osobu koja je pisala podršci prije nego što je ušla u aplikaciju: briše se njen nalog i nacrt djelatnosti. Brisanje je trajno.":
    [
      "For a person who wrote to support before entering the app: their account and the business draft are erased. The erasure is permanent.",
      "Für eine Person, die dem Support geschrieben hat, bevor sie die App betreten hat: Ihr Konto und der Betriebsentwurf werden gelöscht. Die Löschung ist endgültig.",
      "لشخص راسل الدعم قبل دخوله التطبيق: يُحذف حسابه ومسودة نشاطه التجاري. الحذف نهائي.",
      "Uygulamaya girmeden önce desteğe yazan kişi için: hesabı ve işletme taslağı silinir. Silme kalıcıdır.",
    ],
  "Email adresa iz pretprijave": [
    "Email address from the pre-registration",
    "E-Mail-Adresse aus der Voranmeldung",
    "عنوان البريد الإلكتروني من التسجيل المسبق",
    "Ön kayıttaki e-posta adresi",
  ],
  "Potvrđujem trajno brisanje ove pretprijave.": [
    "I confirm the permanent erasure of this pre-registration.",
    "Ich bestätige die endgültige Löschung dieser Voranmeldung.",
    "أؤكد الحذف النهائي لهذا التسجيل المسبق.",
    "Bu ön kaydın kalıcı olarak silinmesini onaylıyorum.",
  ],
  "Trajno obriši pretprijavu": [
    "Erase the pre-registration for good",
    "Voranmeldung endgültig löschen",
    "احذف التسجيل المسبق نهائيًا",
    "Ön kaydı kalıcı olarak sil",
  ],
  "Pretprijava je obrisana.": [
    "The pre-registration is erased.",
    "Die Voranmeldung ist gelöscht.",
    "حُذف التسجيل المسبق.",
    "Ön kayıt silindi.",
  ],
  "Nema pretprijave s tom email adresom.": [
    "There is no pre-registration with that email address.",
    "Es gibt keine Voranmeldung mit dieser E-Mail-Adresse.",
    "لا يوجد تسجيل مسبق بهذا العنوان.",
    "Bu e-posta adresiyle bir ön kayıt yok.",
  ],
  "Ovaj nalog je već u upotrebi. Briše se kroz zahtjev iz samog naloga.": [
    "This account is already in use. It is erased through a request from the account itself.",
    "Dieses Konto ist bereits in Gebrauch. Es wird über einen Antrag aus dem Konto selbst gelöscht.",
    "هذا الحساب مستخدم بالفعل. يُحذف عبر طلب من الحساب نفسه.",
    "Bu hesap zaten kullanılıyor. Hesabın kendisinden gelen bir istekle silinir.",
  ],

  // What a refused request says
  "Prijava više nije dostupna. Prijavi se ponovo.": [
    "You are no longer signed in. Sign in again.",
    "Du bist nicht mehr angemeldet. Melde dich erneut an.",
    "لم تعد مسجّل الدخول. سجّل الدخول مرة أخرى.",
    "Oturumun artık açık değil. Yeniden giriş yap.",
  ],
  "Previše pokušaja. Pokušaj ponovo za nekoliko minuta.": [
    "Too many attempts. Try again in a few minutes.",
    "Zu viele Versuche. Versuche es in einigen Minuten erneut.",
    "محاولات كثيرة جدًا. حاول مرة أخرى بعد بضع دقائق.",
    "Çok fazla deneme. Birkaç dakika sonra tekrar dene.",
  ],
  "Radnja nije uspjela. Ništa nije potvrđeno; provjeri i pokušaj ponovo.": [
    "The action did not succeed. Nothing is confirmed; check and try again.",
    "Die Aktion ist nicht gelungen. Nichts ist bestätigt; prüfe und versuche es erneut.",
    "لم تنجح العملية. لم يُؤكَّد شيء؛ تحقق وحاول مرة أخرى.",
    "İşlem başarısız oldu. Hiçbir şey onaylanmadı; kontrol et ve tekrar dene.",
  ],
};
