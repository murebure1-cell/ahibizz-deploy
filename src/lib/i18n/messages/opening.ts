import type { Messages } from "./types";

// The two e-mails of 2026-11-30 (migration 0069): "AhiBizz je otvoren", with the
// administration's screen that sends it, and the note to the administration that accounts wait
// for approval. The messages themselves go out in Bosnian, like the others the app sends; their
// texts stand here so a translation is ready.
export const opening: Messages = {
  // "AhiBizz je otvoren"
  "AhiBizz je otvoren — AhiBizz": [
    "AhiBizz is open — AhiBizz",
    "AhiBizz ist geöffnet — AhiBizz",
    "AhiBizz مفتوح الآن — AhiBizz",
    "AhiBizz açıldı — AhiBizz",
  ],
  "AhiBizz je otvoren": [
    "AhiBizz is open",
    "AhiBizz ist geöffnet",
    "AhiBizz مفتوح الآن",
    "AhiBizz açıldı",
  ],
  "Aplikacija AhiBizz je sada otvorena.": [
    "The AhiBizz app is now open.",
    "Die AhiBizz-App ist jetzt geöffnet.",
    "تطبيق AhiBizz مفتوح الآن.",
    "AhiBizz uygulaması artık açık.",
  ],
  "Možeš se prijaviti svojim podacima.": [
    "You can sign in with your details.",
    "Du kannst dich mit deinen Daten anmelden.",
    "يمكنك تسجيل الدخول ببياناتك.",
    "Bilgilerinle giriş yapabilirsin.",
  ],
  "Tvoj lični profil i djelatnost su javni. Kad uđeš, dodaj svoju fotografiju i dopuni što nedostaje; aplikacija ti pokaže šta.":
    [
      "Your personal profile and your business are public. Once you are in, add your photo and fill in what is missing; the app shows you what.",
      "Dein persönliches Profil und dein Betrieb sind öffentlich. Füge nach dem Anmelden dein Foto hinzu und ergänze, was fehlt; die App zeigt dir, was.",
      "ملفك الشخصي ونشاطك التجاري عامان. بعد الدخول أضف صورتك وأكمل ما ينقص؛ التطبيق يُريك ما هو.",
      "Kişisel profilin ve işletmen herkese açık. Girdikten sonra fotoğrafını ekle ve eksikleri tamamla; uygulama neyin eksik olduğunu gösterir.",
    ],
  "Za ulazak prvo postavi lozinku.": [
    "To get in, first set a password.",
    "Um hineinzukommen, lege zuerst ein Passwort fest.",
    "للدخول، عيّن كلمة مرور أولًا.",
    "Giriş için önce bir şifre belirle.",
  ],
  "Postavi lozinku sada; prijava radi kad nalog bude odobren.": [
    "Set your password now; signing in works once the account is approved.",
    "Lege dein Passwort jetzt fest; die Anmeldung funktioniert, sobald das Konto freigegeben ist.",
    "عيّن كلمة المرور الآن؛ يعمل تسجيل الدخول بعد الموافقة على الحساب.",
    "Şifreni şimdi belirle; giriş, hesap onaylandığında çalışır.",
  ],
  "Tada se možeš prijaviti svojim podacima.": [
    "Then you can sign in with your details.",
    "Dann kannst du dich mit deinen Daten anmelden.",
    "عندها يمكنك تسجيل الدخول ببياناتك.",
    "O zaman bilgilerinle giriş yapabilirsin.",
  ],
  "Postavljanjem lozinke potvrđuješ i email adresu.": [
    "Setting the password also confirms your email address.",
    "Mit dem Passwort bestätigst du auch deine E-Mail-Adresse.",
    "بتعيين كلمة المرور تؤكد أيضًا بريدك الإلكتروني.",
    "Şifreyi belirlemek e-posta adresini de doğrular.",
  ],
  "Za ulazak prvo potvrdi email adresu.": [
    "To get in, first confirm your email address.",
    "Um hineinzukommen, bestätige zuerst deine E-Mail-Adresse.",
    "للدخول، أكّد بريدك الإلكتروني أولًا.",
    "Giriş için önce e-posta adresini doğrula.",
  ],
  "Potvrdi email": [
    "Confirm email",
    "E-Mail bestätigen",
    "تأكيد البريد الإلكتروني",
    "E-postayı doğrula",
  ],
  "Administracija ručno odobrava nove naloge. Kad tvoj bude odobren, dobit ćeš email.": [
    "The administration approves new accounts by hand. You will get an email when yours is approved.",
    "Die Verwaltung gibt neue Konten von Hand frei. Du bekommst eine E-Mail, sobald deines freigegeben ist.",
    "توافق الإدارة على الحسابات الجديدة يدويًا. ستصلك رسالة عندما تتم الموافقة على حسابك.",
    "Yönetim yeni hesapları elle onaylar. Hesabın onaylandığında e-posta alacaksın.",
  ],
  "Link vrijedi {count} sat.": [
    "The link is valid for {count} {count|hour|hours}.",
    "Der Link gilt {count} {count|Stunde|Stunden}.",
    "الرابط صالح لمدة {count} {count|ساعة|ساعات}.",
    "Bağlantı {count} saat geçerlidir.",
  ],
  "Link vrijedi {count} sata.": [
    "The link is valid for {count} {count|hour|hours}.",
    "Der Link gilt {count} {count|Stunde|Stunden}.",
    "الرابط صالح لمدة {count} {count|ساعة|ساعات}.",
    "Bağlantı {count} saat geçerlidir.",
  ],
  "Link vrijedi {count} sati.": [
    "The link is valid for {count} {count|hour|hours}.",
    "Der Link gilt {count} {count|Stunde|Stunden}.",
    "الرابط صالح لمدة {count} {count|ساعة|ساعات}.",
    "Bağlantı {count} saat geçerlidir.",
  ],
  "Ako istekne, koristi Zaboravljena lozinka na stranici za prijavu.": [
    "If it expires, use Forgot password on the sign-in page.",
    "Wenn er abläuft, nutze „Passwort vergessen“ auf der Anmeldeseite.",
    "إذا انتهت صلاحيته، استخدم «نسيت كلمة المرور» في صفحة تسجيل الدخول.",
    "Süresi dolarsa giriş sayfasında Şifremi unuttum seçeneğini kullan.",
  ],
  "Ako istekne, na stranici za prijavu odaberi Pošalji novu potvrdu emaila.": [
    "If it expires, choose Send a new email confirmation on the sign-in page.",
    "Wenn er abläuft, wähle auf der Anmeldeseite „Neue E-Mail-Bestätigung senden“.",
    "إذا انتهت صلاحيته، اختر «إرسال تأكيد جديد للبريد» في صفحة تسجيل الدخول.",
    "Süresi dolarsa giriş sayfasında Yeni e-posta doğrulaması gönder seçeneğini seç.",
  ],
  "Ako nalog nije tvoj, zanemari ovu poruku.": [
    "If the account is not yours, ignore this message.",
    "Wenn das Konto nicht deines ist, ignoriere diese Nachricht.",
    "إذا لم يكن الحساب لك، فتجاهل هذه الرسالة.",
    "Hesap senin değilse bu mesajı yok say.",
  ],

  // To the administration
  "Nalozi čekaju odobrenje — AhiBizz": [
    "Accounts await approval — AhiBizz",
    "Konten warten auf Freigabe — AhiBizz",
    "حسابات بانتظار الموافقة — AhiBizz",
    "Hesaplar onay bekliyor — AhiBizz",
  ],
  "Nalozi čekaju odobrenje": [
    "Accounts await approval",
    "Konten warten auf Freigabe",
    "حسابات بانتظار الموافقة",
    "Hesaplar onay bekliyor",
  ],
  "Ovi nalozi su potvrdili email i čekaju odluku:": [
    "These accounts confirmed their email and await a decision:",
    "Diese Konten haben ihre E-Mail bestätigt und warten auf eine Entscheidung:",
    "أكّدت هذه الحسابات بريدها الإلكتروني وتنتظر القرار:",
    "Bu hesaplar e-postalarını doğruladı ve karar bekliyor:",
  ],
  "Ukupno čeka odobrenje: {count}.": [
    "Awaiting approval in total: {count}.",
    "Insgesamt warten auf Freigabe: {count}.",
    "إجمالي الحسابات بانتظار الموافقة: {count}.",
    "Toplam onay bekleyen: {count}.",
  ],
  "Pregledaj naloge": ["Review accounts", "Konten prüfen", "مراجعة الحسابات", "Hesapları incele"],
  "Šaljemo najviše jedan ovakav email u 10 minuta. Novi nalozi dolaze u sljedećem.": [
    "We send at most one such email every 10 minutes. New accounts come in the next one.",
    "Wir senden höchstens eine solche E-Mail alle 10 Minuten. Neue Konten folgen in der nächsten.",
    "نرسل رسالة واحدة كهذه كل 10 دقائق على الأكثر. تأتي الحسابات الجديدة في الرسالة التالية.",
    "Bu tür e-postayı en fazla 10 dakikada bir göndeririz. Yeni hesaplar bir sonrakinde gelir.",
  ],

  // The administration's screen
  "Email o otvaranju": [
    "Opening email",
    "E-Mail zur Eröffnung",
    "رسالة الافتتاح",
    "Açılış e-postası",
  ],
  "Jedan email svima koji su tražili nalog: da je aplikacija otvorena i kako da uđu. Svaka osoba ga dobija jednom.":
    [
      "One email to everyone who asked for an account: that the app is open and how to get in. Each person gets it once.",
      "Eine E-Mail an alle, die ein Konto beantragt haben: dass die App geöffnet ist und wie sie hineinkommen. Jede Person erhält sie einmal.",
      "رسالة واحدة لكل من طلب حسابًا: أن التطبيق مفتوح وكيف يدخلون. يتلقاها كل شخص مرة واحدة.",
      "Hesap isteyen herkese tek bir e-posta: uygulamanın açık olduğu ve nasıl girecekleri. Her kişi bunu bir kez alır.",
    ],
  "Prvo otvori aplikaciju. Dok je zatvorena, ovaj email se ne šalje.": [
    "Open the app first. While it is closed, this email is not sent.",
    "Öffne zuerst die App. Solange sie geschlossen ist, wird diese E-Mail nicht gesendet.",
    "افتح التطبيق أولًا. ما دام مغلقًا، لا تُرسل هذه الرسالة.",
    "Önce uygulamayı aç. Kapalıyken bu e-posta gönderilmez.",
  ],
  "Aplikacija je otvorena.": [
    "The app is open.",
    "Die App ist geöffnet.",
    "التطبيق مفتوح.",
    "Uygulama açık.",
  ],
  Primaoci: ["Recipients", "Empfänger", "المستلمون", "Alıcılar"],
  "Sa lozinkom": ["With a password", "Mit Passwort", "مع كلمة مرور", "Şifreli"],
  "Lozinka ili Google · dugme „Prijavi se“": [
    "Password or Google · button “Sign in”",
    "Passwort oder Google · Schaltfläche „Anmelden“",
    "كلمة مرور أو Google · زر «تسجيل الدخول»",
    "Şifre veya Google · “Giriş yap” düğmesi",
  ],
  "Dugme „Postavi lozinku“ s linkom za tu osobu": [
    "Button “Set a password” with a link for that person",
    "Schaltfläche „Passwort festlegen“ mit einem Link für diese Person",
    "زر «عيّن كلمة مرور» مع رابط لهذا الشخص",
    "O kişiye özel bağlantıyla “Şifre belirle” düğmesi",
  ],
  "Email nije potvrđen": [
    "Email not confirmed",
    "E-Mail nicht bestätigt",
    "البريد الإلكتروني غير مؤكد",
    "E-posta doğrulanmadı",
  ],
  "Dugme „Potvrdi email“": [
    "Button “Confirm email”",
    "Schaltfläche „E-Mail bestätigen“",
    "زر «تأكيد البريد الإلكتروني»",
    "“E-postayı doğrula” düğmesi",
  ],
  "Od toga čeka odobrenje": [
    "Of these, awaiting approval",
    "Davon warten auf Freigabe",
    "منها بانتظار الموافقة",
    "Bunlardan onay bekleyen",
  ],
  "Slanje emaila o otvaranju": [
    "Sending the opening email",
    "Versand der E-Mail zur Eröffnung",
    "إرسال رسالة الافتتاح",
    "Açılış e-postasının gönderimi",
  ],
  "Pošalji email o otvaranju": [
    "Send the opening email",
    "E-Mail zur Eröffnung senden",
    "إرسال رسالة الافتتاح",
    "Açılış e-postasını gönder",
  ],
  "Kome je poslano": ["Sent to", "Gesendet an", "أُرسلت إلى", "Gönderilenler"],
  "Slanje je prekinuto. Poslano: {count}; ostale pošalji ponovo.": [
    "Sending stopped. Sent: {count}; send the rest again.",
    "Der Versand wurde unterbrochen. Gesendet: {count}; sende den Rest erneut.",
    "توقف الإرسال. أُرسل: {count}؛ أرسل الباقي مرة أخرى.",
    "Gönderim durdu. Gönderilen: {count}; kalanları yeniden gönder.",
  ],
};
