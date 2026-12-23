import type { Messages } from "./types";

// Warnings, inspection and review trust (spec docs/OPOMENE-I-RECENZIJE.md): the rules a business
// is warned under, the inspector's finding, who found it and the support subject, in the app and
// in the administration. "Standard za meso" and "Administracija" are translated elsewhere.
export const moderation: Messages = {
  // The rules (src/lib/moderation.ts)
  "Islamski principi": [
    "Islamic principles",
    "Islamische Grundsätze",
    "المبادئ الإسلامية",
    "İslami ilkeler",
  ],
  "Zabranjeno u ponudi": [
    "Forbidden in the offer",
    "Verboten im Angebot",
    "محظور في العرض",
    "Teklifte yasak",
  ],
  "Lažna recenzija": ["False review", "Falsche Bewertung", "تقييم كاذب", "Sahte değerlendirme"],
  "Netačni podaci": [
    "Inaccurate details",
    "Falsche Angaben",
    "بيانات غير صحيحة",
    "Yanlış bilgiler",
  ],
  Drugo: ["Other", "Sonstiges", "أخرى", "Diğer"],

  // The inspector's finding and who found it
  "Prekršaj potvrđen": [
    "Breach confirmed",
    "Verstoß bestätigt",
    "تم تأكيد المخالفة",
    "İhlal doğrulandı",
  ],
  "Sve u redu": ["All fine", "Alles in Ordnung", "كل شيء على ما يرام", "Her şey yolunda"],
  Inspektor: ["Inspector", "Inspektor", "مفتش", "Müfettiş"],

  // The support subject of the owner's appeal against a warning
  Opomena: ["Warning", "Verwarnung", "إنذار", "Uyarı"],

  // Screens and entries (spec section 7): shared words
  Opomene: ["Warnings", "Verwarnungen", "الإنذارات", "Uyarılar"],
  Inspekcija: ["Inspection", "Inspektion", "التفتيش", "Denetim"],
  "Opomene i inspekcija": [
    "Warnings and inspection",
    "Verwarnungen und Inspektion",
    "الإنذارات والتفتيش",
    "Uyarılar ve denetim",
  ],
  "Opomena {count} od 3": [
    "Warning {count} of 3",
    "Verwarnung {count} von 3",
    "الإنذار {count} من 3",
    "Uyarı {count}/3",
  ],
  Suspendovana: ["Suspended", "Gesperrt", "موقوف", "Askıya alındı"],
  "Bez opomena": ["No warnings", "Keine Verwarnungen", "لا إنذارات", "Uyarı yok"],
  Dokaz: ["Evidence", "Nachweis", "الدليل", "Kanıt"],
  Nalaz: ["Finding", "Befund", "النتيجة", "Bulgu"],
  Pravila: ["Rules", "Regeln", "القواعد", "Kurallar"],
  "Koje pravilo": ["Which rule", "Welche Regel", "أي قاعدة", "Hangi kural"],
  "Najmanje 10 znakova.": [
    "At least 10 characters.",
    "Mindestens 10 Zeichen.",
    "10 أحرف على الأقل.",
    "En az 10 karakter.",
  ],
  "Fotografija {count}": ["Photo {count}", "Foto {count}", "الصورة {count}", "Fotoğraf {count}"],
  "Ukloni fotografiju {count}": [
    "Remove photo {count}",
    "Foto {count} entfernen",
    "إزالة الصورة {count}",
    "Fotoğraf {count} kaldır",
  ],
  "Fotografija, račun ili zapis posjete. Vidi ga samo administracija.": [
    "A photo, receipt or record of the visit. Only the administration sees it.",
    "Ein Foto, eine Quittung oder ein Besuchsprotokoll. Nur die Administration sieht es.",
    "صورة أو إيصال أو سجل الزيارة. تراه الإدارة فقط.",
    "Fotoğraf, fiş veya ziyaret kaydı. Yalnızca yönetim görür.",
  ],
  "Fotografija mora biti JPEG, PNG ili WebP do 4 MB.": [
    "The photo must be JPEG, PNG or WebP up to 4 MB.",
    "Das Foto muss JPEG, PNG oder WebP bis 4 MB sein.",
    "يجب أن تكون الصورة JPEG أو PNG أو WebP بحجم 4 ميغابايت كحد أقصى.",
    "Fotoğraf en fazla 4 MB JPEG, PNG veya WebP olmalı.",
  ],
  "Ova fotografija je već dodana.": [
    "This photo has already been added.",
    "Dieses Foto wurde bereits hinzugefügt.",
    "تمت إضافة هذه الصورة بالفعل.",
    "Bu fotoğraf zaten eklendi.",
  ],
  "Stanje se u međuvremenu promijenilo. Osvježi stranicu.": [
    "Things have changed in the meantime. Refresh the page.",
    "Der Stand hat sich inzwischen geändert. Lade die Seite neu.",
    "تغيرت الحالة في الأثناء. حدّث الصفحة.",
    "Durum bu arada değişti. Sayfayı yenile.",
  ],

  // Screen 4: findings and reports
  "Pošalji inspektora": [
    "Send an inspector",
    "Inspektor schicken",
    "أرسل مفتشًا",
    "Müfettiş gönder",
  ],
  "Opomena data": ["Warning given", "Verwarnung erteilt", "تم توجيه إنذار", "Uyarı verildi"],
  "Zadatak za inspektora": [
    "Task for the inspector",
    "Aufgabe für den Inspektor",
    "مهمة المفتش",
    "Müfettiş için görev",
  ],
  "Inspektor ne vidi ko je poslao prijavu.": [
    "The inspector does not see who sent the report.",
    "Der Inspektor sieht nicht, wer gemeldet hat.",
    "لا يرى المفتش من أرسل البلاغ.",
    "Müfettiş bildirimi kimin gönderdiğini görmez.",
  ],
  "Još nema inspektora. Dodaj ih u Inspektori.": [
    "No inspectors yet. Add them under Inspectors.",
    "Noch keine Inspektoren. Füge sie unter Inspektoren hinzu.",
    "لا يوجد مفتشون بعد. أضفهم في المفتشين.",
    "Henüz müfettiş yok. Müfettişler bölümünden ekle.",
  ],
  "Ovaj inspektor trenutno ne može primiti zadatak.": [
    "This inspector cannot take a task right now.",
    "Dieser Inspektor kann gerade keine Aufgabe übernehmen.",
    "لا يمكن لهذا المفتش تلقي مهمة الآن.",
    "Bu müfettiş şu anda görev alamaz.",
  ],

  // Screen 1: warnings by business, and the whole account
  "Opomene po djelatnostima": [
    "Warnings by business",
    "Verwarnungen nach Betrieb",
    "الإنذارات حسب النشاط",
    "İşletmeye göre uyarılar",
  ],
  "Nalog nije aktivan.": [
    "The account is not active.",
    "Das Konto ist nicht aktiv.",
    "الحساب غير نشط.",
    "Hesap etkin değil.",
  ],
  "Ovaj nalog se ne može suspendovati.": [
    "This account cannot be suspended.",
    "Dieses Konto kann nicht gesperrt werden.",
    "لا يمكن إيقاف هذا الحساب.",
    "Bu hesap askıya alınamaz.",
  ],
  "Ovog naloga nema.": [
    "This account does not exist.",
    "Dieses Konto gibt es nicht.",
    "هذا الحساب غير موجود.",
    "Bu hesap yok.",
  ],
  "Ove opomene nema.": [
    "This warning does not exist.",
    "Diese Verwarnung gibt es nicht.",
    "هذا الإنذار غير موجود.",
    "Bu uyarı yok.",
  ],

  // Screens 2 and 3: a new warning, the third one
  "Nova opomena": ["New warning", "Neue Verwarnung", "إنذار جديد", "Yeni uyarı"],
  "Dokaz se dodaje najkasnije 24 sata nakon opomene.": [
    "Evidence can be added up to 24 hours after the warning.",
    "Nachweise können bis 24 Stunden nach der Verwarnung ergänzt werden.",
    "يمكن إضافة الدليل خلال 24 ساعة من الإنذار.",
    "Kanıt uyarıdan sonra en geç 24 saat içinde eklenir.",
  ],
  "Djelatnost je suspendovana.": [
    "The business is suspended.",
    "Der Betrieb ist gesperrt.",
    "النشاط موقوف.",
    "İşletme askıda.",
  ],
  "Djelatnost administracije ne dobija opomene.": [
    "A business of the administration gets no warnings.",
    "Ein Betrieb der Administration erhält keine Verwarnungen.",
    "لا يتلقى نشاط الإدارة إنذارات.",
    "Yönetimin işletmesi uyarı almaz.",
  ],
  "Ove djelatnosti nema.": [
    "This business does not exist.",
    "Diesen Betrieb gibt es nicht.",
    "هذا النشاط غير موجود.",
    "Bu işletme yok.",
  ],

  // Screen 5: the inspector
  "Inspektor · oznaku dodijelila administracija": [
    "Inspector · mark given by the administration",
    "Inspektor · Kennzeichnung durch die Administration",
    "مفتش · منحت الإدارة هذه الصفة",
    "Müfettiş · işareti yönetim verdi",
  ],
  "Nenajavljena provjera": [
    "Unannounced check",
    "Unangekündigte Prüfung",
    "تحقق دون إعلان",
    "Habersiz kontrol",
  ],
  "Zadatak od administracije": [
    "Task from the administration",
    "Aufgabe der Administration",
    "مهمة من الإدارة",
    "Yönetimden görev",
  ],
  "Ne najavljuj posjetu.": [
    "Do not announce the visit.",
    "Kündige den Besuch nicht an.",
    "لا تعلن عن الزيارة.",
    "Ziyareti önceden bildirme.",
  ],
  "Šta je zatečeno": ["What was found", "Was vorgefunden wurde", "ما الذي وُجد", "Ne bulundu"],
  "Datum posjete": ["Date of the visit", "Datum des Besuchs", "تاريخ الزيارة", "Ziyaret tarihi"],
  "Pošalji nalaz": ["Send the finding", "Befund senden", "أرسل النتيجة", "Bulguyu gönder"],
  "Nalaz je poslan administraciji.": [
    "The finding was sent to the administration.",
    "Der Befund wurde an die Administration gesendet.",
    "أُرسلت النتيجة إلى الإدارة.",
    "Bulgu yönetime gönderildi.",
  ],
  "Datum posjete ne može biti u budućnosti ni prije zadatka.": [
    "The date of the visit cannot be in the future or before the task.",
    "Das Besuchsdatum darf nicht in der Zukunft oder vor der Aufgabe liegen.",
    "لا يمكن أن يكون تاريخ الزيارة في المستقبل أو قبل المهمة.",
    "Ziyaret tarihi gelecekte veya görevden önce olamaz.",
  ],
  "Otvoreni zadaci": ["Open tasks", "Offene Aufgaben", "المهام المفتوحة", "Açık görevler"],
  "Poslani nalazi": [
    "Findings sent",
    "Gesendete Befunde",
    "النتائج المرسلة",
    "Gönderilen bulgular",
  ],
  "Nema otvorenih zadataka.": [
    "No open tasks.",
    "Keine offenen Aufgaben.",
    "لا توجد مهام مفتوحة.",
    "Açık görev yok.",
  ],
  "Čeka nalaz": ["Awaiting finding", "Befund ausstehend", "بانتظار النتيجة", "Bulgu bekleniyor"],
  "Nalaz poslan": ["Finding sent", "Befund gesendet", "أُرسلت النتيجة", "Bulgu gönderildi"],
  "Zadatke šalje administracija. Ne najavljuj posjetu, a nalaz pošalji odmah nakon nje.": [
    "The administration sends the tasks. Do not announce the visit, and send the finding right after it.",
    "Die Aufgaben schickt die Administration. Kündige den Besuch nicht an und sende den Befund gleich danach.",
    "ترسل الإدارة المهام. لا تعلن عن الزيارة، وأرسل النتيجة مباشرة بعدها.",
    "Görevleri yönetim gönderir. Ziyareti önceden bildirme, bulguyu hemen ardından gönder.",
  ],
  "Ova stranica je samo za inspektore. Oznaku dodjeljuje administracija.": [
    "This page is for inspectors only. The administration gives the mark.",
    "Diese Seite ist nur für Inspektoren. Die Kennzeichnung vergibt die Administration.",
    "هذه الصفحة للمفتشين فقط. تمنح الإدارة هذه الصفة.",
    "Bu sayfa yalnızca müfettişler içindir. İşareti yönetim verir.",
  ],
  "Ovog zadatka više nema.": [
    "This task no longer exists.",
    "Diese Aufgabe gibt es nicht mehr.",
    "هذه المهمة لم تعد موجودة.",
    "Bu görev artık yok.",
  ],

  // Screen 6: the owner
  "Utvrđeno nenajavljenom provjerom {date}": [
    "Found in an unannounced check on {date}.",
    "Bei einer unangekündigten Prüfung am {date} festgestellt.",
    "تم التحقق منه في زيارة دون إعلان بتاريخ {date}.",
    "{date} tarihli habersiz kontrolde tespit edildi.",
  ],
  "Treća opomena suspenduje ovu djelatnost. Nalog i ostale djelatnosti nisu pogođeni.": [
    "The third warning suspends this business. The account and the other businesses are not affected.",
    "Die dritte Verwarnung sperrt diesen Betrieb. Das Konto und die anderen Betriebe sind nicht betroffen.",
    "الإنذار الثالث يوقف هذا النشاط. لا يتأثر الحساب ولا الأنشطة الأخرى.",
    "Üçüncü uyarı bu işletmeyi askıya alır. Hesap ve diğer işletmeler etkilenmez.",
  ],
  "Djelatnost se ne vidi u pretrazi, na mapi ni na svojoj stranici. Nalog i ostale djelatnosti ostaju.":
    [
      "The business is not shown in search, on the map or on its own page. The account and the other businesses stay.",
      "Der Betrieb ist in der Suche, auf der Karte und auf seiner Seite nicht sichtbar. Das Konto und die anderen Betriebe bleiben.",
      "لا يظهر النشاط في البحث ولا على الخريطة ولا في صفحته. يبقى الحساب والأنشطة الأخرى.",
      "İşletme aramada, haritada ve kendi sayfasında görünmez. Hesap ve diğer işletmeler kalır.",
    ],
  "Ako misliš da opomena nije tačna, uloži žalbu. Odgovor stiže na email.": [
    "If you think the warning is wrong, file an appeal. The answer comes by email.",
    "Wenn du die Verwarnung für falsch hältst, lege Einspruch ein. Die Antwort kommt per E-Mail.",
    "إذا كنت تعتقد أن الإنذار غير صحيح، قدّم اعتراضًا. يصلك الرد بالبريد الإلكتروني.",
    "Uyarının yanlış olduğunu düşünüyorsan itiraz et. Yanıt e-postayla gelir.",
  ],
  "Djelatnost je suspendovana nakon treće opomene i ne može se objaviti.": [
    "The business was suspended after the third warning and cannot be published.",
    "Der Betrieb wurde nach der dritten Verwarnung gesperrt und kann nicht veröffentlicht werden.",
    "تم إيقاف النشاط بعد الإنذار الثالث ولا يمكن نشره.",
    "İşletme üçüncü uyarıdan sonra askıya alındı ve yayımlanamaz.",
  ],

  // The owner's appeal against one warning (support subject "warning"), decision of 2026-12-01
  "Žalba na opomenu": [
    "Appeal against a warning",
    "Einspruch gegen eine Verwarnung",
    "اعتراض على إنذار",
    "Uyarıya itiraz",
  ],
  "AhiBizz – žalba na opomenu": [
    "AhiBizz – appeal against a warning",
    "AhiBizz – Einspruch gegen eine Verwarnung",
    "AhiBizz – اعتراض على إنذار",
    "AhiBizz – uyarıya itiraz",
  ],
  // The owner's appeal: its button on each warning, the form and its confirmation (2026-12-02)
  "Uloži žalbu": ["File an appeal", "Einspruch einlegen", "قدّم اعتراضًا", "İtiraz et"],
  "Razlog žalbe": [
    "Reason for the appeal",
    "Grund des Einspruchs",
    "سبب الاعتراض",
    "İtiraz nedeni",
  ],
  "Pošalji žalbu": ["Send the appeal", "Einspruch senden", "أرسل الاعتراض", "İtirazı gönder"],
  "Žalba je zaprimljena. Odgovor stiže na email.": [
    "The appeal was received. The answer comes by email.",
    "Der Einspruch ist eingegangen. Die Antwort kommt per E-Mail.",
    "تم استلام الاعتراض. يصلك الرد بالبريد الإلكتروني.",
    "İtiraz alındı. Yanıt e-postayla gelir.",
  ],
  "Razlog žalbe:": [
    "Reason for the appeal:",
    "Grund des Einspruchs:",
    "سبب الاعتراض:",
    "İtiraz nedeni:",
  ],
  "Objasni zašto misliš da opomena nije tačna. Ništa drugo ne treba priložiti. Odgovor stiže na email.":
    [
      "Explain why you think the warning is wrong. Nothing else needs to be attached. The answer comes by email.",
      "Erkläre, warum du die Verwarnung für falsch hältst. Sonst muss nichts beigefügt werden. Die Antwort kommt per E-Mail.",
      "اشرح لماذا تعتقد أن الإنذار غير صحيح. لا حاجة لإرفاق أي شيء آخر. يصلك الرد بالبريد الإلكتروني.",
      "Uyarının neden yanlış olduğunu açıkla. Başka bir şey eklemen gerekmez. Yanıt e-postayla gelir.",
    ],
  "U poruci ostavi oznaku opomene i objasni zašto misliš da nije tačna.": [
    "Keep the warning's reference in the message and explain why you think it is wrong.",
    "Lass die Kennung der Verwarnung in der Nachricht und erkläre, warum du sie für falsch hältst.",
    "اترك رمز الإنذار في الرسالة واشرح لماذا تعتقد أنه غير صحيح.",
    "Mesajda uyarının kodunu bırak ve neden yanlış olduğunu düşündüğünü açıkla.",
  ],

  // Screen 7: the inspector's mark
  "Oznaka Inspektor": ["Inspector mark", "Kennzeichnung Inspektor", "صفة مفتش", "Müfettiş işareti"],
  "Inspektor može biti samo odobren lični nalog s potvrđenim emailom.": [
    "Only an approved personal account with a confirmed email can be an inspector.",
    "Inspektor kann nur ein freigegebenes persönliches Konto mit bestätigter E-Mail sein.",
    "يمكن أن يكون المفتش حسابًا شخصيًا معتمدًا ببريد إلكتروني مؤكد فقط.",
    "Yalnızca e-postası doğrulanmış, onaylı kişisel hesap müfettiş olabilir.",
  ],

  // P: anyone's report of a business
  "Prijavi kršenje pravila": [
    "Report a breach of the rules",
    "Regelverstoß melden",
    "أبلغ عن مخالفة القواعد",
    "Kural ihlalini bildir",
  ],
  "Napiši konkretno: šta, kada i gdje. Najmanje 20 znakova.": [
    "Be specific: what, when and where. At least 20 characters.",
    "Schreib konkret: was, wann und wo. Mindestens 20 Zeichen.",
    "كن محددًا: ماذا ومتى وأين. 20 حرفًا على الأقل.",
    "Somut yaz: ne, ne zaman ve nerede. En az 20 karakter.",
  ],
  "Prijava je poslana. Administracija šalje nenajavljenu provjeru.": [
    "The report was sent. The administration sends an unannounced check.",
    "Die Meldung wurde gesendet. Die Administration schickt eine unangekündigte Prüfung.",
    "تم إرسال البلاغ. ترسل الإدارة تحققًا دون إعلان.",
    "Bildirim gönderildi. Yönetim habersiz bir kontrol gönderir.",
  ],
  "Prijava ide administraciji, koja šalje nenajavljenog inspektora. Inspektor ne vidi ko je prijavio.":
    [
      "The report goes to the administration, which sends an unannounced inspector. The inspector does not see who reported.",
      "Die Meldung geht an die Administration, die einen unangekündigten Inspektor schickt. Der Inspektor sieht nicht, wer gemeldet hat.",
      "يذهب البلاغ إلى الإدارة التي ترسل مفتشًا دون إعلان. لا يرى المفتش من أبلغ.",
      "Bildirim, habersiz bir müfettiş gönderen yönetime gider. Müfettiş kimin bildirdiğini görmez.",
    ],
  "Previše prijava. Pokušaj kasnije.": [
    "Too many reports. Try later.",
    "Zu viele Meldungen. Versuch es später.",
    "بلاغات كثيرة جدًا. حاول لاحقًا.",
    "Çok fazla bildirim. Daha sonra dene.",
  ],
  "Prijave se primaju kad se AhiBizz otvori.": [
    "Reports are taken once AhiBizz opens.",
    "Meldungen werden angenommen, sobald AhiBizz öffnet.",
    "تُقبل البلاغات عند افتتاح AhiBizz.",
    "Bildirimler AhiBizz açılınca alınır.",
  ],
  "Ova djelatnost se trenutno ne može prijaviti.": [
    "This business cannot be reported right now.",
    "Dieser Betrieb kann gerade nicht gemeldet werden.",
    "لا يمكن الإبلاغ عن هذا النشاط حاليًا.",
    "Bu işletme şu anda bildirilemez.",
  ],

  // Review trust (migration 0072): the review form for members and guests, how a review is shown,
  // the guest's confirmation page and the administration's list.
  "Šta je bilo dobro, a šta loše": [
    "What was good and what was bad",
    "Was war gut und was schlecht",
    "ما الذي كان جيدًا وما الذي كان سيئًا",
    "Ne iyiydi, ne kötüydü",
  ],
  "Napiši konkretno: šta, kada i kako.": [
    "Be specific: what, when and how.",
    "Schreib konkret: was, wann und wie.",
    "اكتب بشكل محدد: ماذا ومتى وكيف.",
    "Somut yaz: ne, ne zaman ve nasıl.",
  ],
  "Dodaj dokaz (nije obavezno)": [
    "Add proof (optional)",
    "Nachweis hinzufügen (freiwillig)",
    "أضف إثباتًا (اختياري)",
    "Kanıt ekle (isteğe bağlı)",
  ],
  "Račun ili slika. Vidi ga samo administracija.": [
    "A receipt or a photo. Only the administration sees it.",
    "Eine Rechnung oder ein Foto. Nur die Administration sieht es.",
    "فاتورة أو صورة. لا تراها إلا الإدارة.",
    "Fiş veya fotoğraf. Yalnızca yönetim görür.",
  ],
  "Izaberi ocjenu.": ["Choose a rating.", "Wähle eine Bewertung.", "اختر تقييمًا.", "Bir puan seç."],
  "Upiši opis.": [
    "Write a description.",
    "Schreib eine Beschreibung.",
    "اكتب وصفًا.",
    "Bir açıklama yaz.",
  ],
  "Upiši datum posjete, najkasnije danas.": [
    "Enter the date of the visit, today at the latest.",
    "Gib das Datum des Besuchs an, spätestens heute.",
    "أدخل تاريخ الزيارة، اليوم على الأكثر.",
    "Ziyaret tarihini yaz, en geç bugün.",
  ],
  "Provjeri polja i pokušaj ponovo.": [
    "Check the fields and try again.",
    "Prüfe die Felder und versuch es erneut.",
    "تحقق من الحقول وحاول مرة أخرى.",
    "Alanları kontrol et ve tekrar dene.",
  ],
  "Ova djelatnost trenutno ne prima recenzije.": [
    "This business is not taking reviews right now.",
    "Dieser Betrieb nimmt gerade keine Bewertungen an.",
    "هذا النشاط لا يستقبل تقييمات حاليًا.",
    "Bu işletme şu anda değerlendirme almıyor.",
  ],
  "Provjeri email i otvori link da se recenzija objavi.": [
    "Check your email and open the link to publish the review.",
    "Sieh in deine E-Mails und öffne den Link, damit die Bewertung erscheint.",
    "تحقق من بريدك وافتح الرابط لنشر التقييم.",
    "E-postanı kontrol et ve değerlendirmenin yayımlanması için bağlantıyı aç.",
  ],
  "Recenzija je poslana, ali dokaz nije sačuvan.": [
    "The review was sent, but the proof was not saved.",
    "Die Bewertung wurde gesendet, aber der Nachweis wurde nicht gespeichert.",
    "أُرسل التقييم، لكن الإثبات لم يُحفظ.",
    "Değerlendirme gönderildi ama kanıt kaydedilmedi.",
  ],
  "Recenzija je sačuvana, ali dokaz nije sačuvan.": [
    "The review was saved, but the proof was not saved.",
    "Die Bewertung wurde gespeichert, aber der Nachweis nicht.",
    "حُفظ التقييم، لكن الإثبات لم يُحفظ.",
    "Değerlendirme kaydedildi ama kanıt kaydedilmedi.",
  ],
  "Email (ne objavljuje se)": [
    "Email (never published)",
    "E-Mail (wird nicht veröffentlicht)",
    "البريد الإلكتروني (لا يُنشر)",
    "E-posta (yayımlanmaz)",
  ],
  "Pošalji recenziju": [
    "Send review",
    "Bewertung senden",
    "أرسل التقييم",
    "Değerlendirmeyi gönder",
  ],
  "Bez naloga: šaljemo link na email, a recenzija se objavljuje kad ga otvoriš.": [
    "Without an account: we email you a link, and the review is published when you open it.",
    "Ohne Konto: Wir schicken dir einen Link per E-Mail, und die Bewertung erscheint, wenn du ihn öffnest.",
    "بدون حساب: نرسل رابطًا إلى بريدك، ويُنشر التقييم عندما تفتحه.",
    "Hesapsız: e-postana bir bağlantı göndeririz, değerlendirme onu açtığında yayımlanır.",
  ],
  "Posjeta {date}": ["Visit {date}", "Besuch {date}", "الزيارة {date}", "Ziyaret {date}"],
  "Uz dokaz": ["With proof", "Mit Nachweis", "مع إثبات", "Kanıtlı"],
  Ukusno: ["Tasty", "Lecker", "لذيذ", "Lezzetli"],
  Ljubazni: ["Friendly", "Freundlich", "ودودون", "Güler yüzlü"],
  Čisto: ["Clean", "Sauber", "نظيف", "Temiz"],
  Brzo: ["Fast", "Schnell", "سريع", "Hızlı"],
  "Dobra cijena": ["Good price", "Guter Preis", "سعر جيد", "Uygun fiyat"],
  "Svaka recenzija ima ime, datum posjete i opis. „Uz dokaz” znači da je administracija vidjela račun ili sliku.":
    [
      "Every review has a name, the date of the visit and a description. “With proof” means the administration has seen a receipt or a photo.",
      "Jede Bewertung hat einen Namen, das Datum des Besuchs und eine Beschreibung. „Mit Nachweis“ heißt, dass die Administration eine Rechnung oder ein Foto gesehen hat.",
      "لكل تقييم اسم وتاريخ الزيارة ووصف. «مع إثبات» يعني أن الإدارة رأت فاتورة أو صورة.",
      "Her değerlendirmede ad, ziyaret tarihi ve açıklama bulunur. “Kanıtlı”, yönetimin bir fiş veya fotoğraf gördüğü anlamına gelir.",
    ],
  "Dokaz je poslan administraciji.": [
    "The proof was sent to the administration.",
    "Der Nachweis wurde an die Administration gesendet.",
    "أُرسل الإثبات إلى الإدارة.",
    "Kanıt yönetime gönderildi.",
  ],
  "Potvrdi recenziju": [
    "Confirm the review",
    "Bewertung bestätigen",
    "أكّد التقييم",
    "Değerlendirmeyi onayla",
  ],
  "Recenzija je objavljena.": [
    "The review is published.",
    "Die Bewertung ist veröffentlicht.",
    "نُشر التقييم.",
    "Değerlendirme yayımlandı.",
  ],
  "Link je istekao ili je već iskorišten. Ako je recenzija objavljena, vidi je na stranici djelatnosti.":
    [
      "The link has expired or was already used. If the review is published, you can see it on the business page.",
      "Der Link ist abgelaufen oder wurde schon benutzt. Wenn die Bewertung veröffentlicht ist, siehst du sie auf der Seite des Betriebs.",
      "انتهت صلاحية الرابط أو استُخدم من قبل. إذا نُشر التقييم فستجده في صفحة النشاط.",
      "Bağlantının süresi doldu ya da zaten kullanıldı. Değerlendirme yayımlandıysa işletmenin sayfasında görürsün.",
    ],
  "Sa svog naloga već imaš recenziju ove djelatnosti, pa ova nije objavljena. Broji se jedna recenzija po osobi.":
    [
      "You already have a review of this business from your account, so this one was not published. One review per person counts.",
      "Du hast über dein Konto schon eine Bewertung dieses Betriebs, deshalb wurde diese nicht veröffentlicht. Es zählt eine Bewertung pro Person.",
      "لديك من حسابك تقييم لهذا النشاط، لذلك لم يُنشر هذا التقييم. يُحتسب تقييم واحد لكل شخص.",
      "Hesabından bu işletme için zaten bir değerlendirmen var, bu yüzden bu yayımlanmadı. Kişi başına bir değerlendirme sayılır.",
    ],
  "Recenzija se objavljuje kad dodirneš dugme.": [
    "The review is published when you tap the button.",
    "Die Bewertung erscheint, wenn du auf die Schaltfläche tippst.",
    "يُنشر التقييم عندما تضغط على الزر.",
    "Değerlendirme düğmeye dokunduğunda yayımlanır.",
  ],
  // The privacy page (/privatnost): a guest's review, its proof and how long it is kept.
  "Recenzija bez naloga": [
    "Review without an account",
    "Bewertung ohne Konto",
    "تقييم بدون حساب",
    "Hesapsız değerlendirme",
  ],
  "ime i prezime, datum posjete, ocjena i opis postaju javni kad recenziju potvrdiš linkom iz emaila. Email adresu koristimo samo za taj link i za obavijest ako se recenzija ukloni; ne objavljuje se i ne vidi je djelatnost. Dokaz (račun ili slika), ako ga dodaš, vidi samo administracija, i kod recenzije člana.":
    [
      "your name, the date of the visit, the rating and the description become public when you confirm the review with the link from the email. We use the email address only for that link and to tell you if the review is removed; it is never published and the business does not see it. Proof (a receipt or a photo), if you add it, is seen only by the administration, also for a member's review.",
      "Name, Datum des Besuchs, Bewertung und Beschreibung werden öffentlich, wenn du die Bewertung über den Link aus der E-Mail bestätigst. Die E-Mail-Adresse nutzen wir nur für diesen Link und für eine Nachricht, falls die Bewertung entfernt wird; sie wird nie veröffentlicht und der Betrieb sieht sie nicht. Einen Nachweis (Rechnung oder Foto), wenn du ihn hinzufügst, sieht nur die Administration, auch bei der Bewertung eines Mitglieds.",
      "يصبح الاسم وتاريخ الزيارة والتقييم والوصف علنية عندما تؤكد التقييم عبر الرابط في البريد. نستخدم البريد الإلكتروني فقط لهذا الرابط ولإبلاغك إذا أُزيل التقييم؛ لا يُنشر أبدًا ولا يراه النشاط. الإثبات (فاتورة أو صورة)، إن أضفته، لا تراه إلا الإدارة، وكذلك في تقييم العضو.",
      "adın, ziyaret tarihi, puan ve açıklama, değerlendirmeyi e-postadaki bağlantıyla onayladığında herkese açık olur. E-posta adresini yalnızca bu bağlantı ve değerlendirme kaldırılırsa haber vermek için kullanırız; asla yayımlanmaz ve işletme onu görmez. Eklersen kanıtı (fiş veya fotoğraf) yalnızca yönetim görür, üye değerlendirmelerinde de.",
    ],
  "Recenzija bez naloga koja nije potvrđena: briše se nakon 7 dana. Potvrđenu brišemo na tvoj zahtjev.":
    [
      "A review without an account that is not confirmed: deleted after 7 days. A confirmed one we delete at your request.",
      "Eine nicht bestätigte Bewertung ohne Konto: wird nach 7 Tagen gelöscht. Eine bestätigte löschen wir auf deinen Wunsch.",
      "التقييم بدون حساب غير المؤكَّد: يُحذف بعد 7 أيام. والمؤكَّد نحذفه بناءً على طلبك.",
      "Onaylanmamış hesapsız değerlendirme: 7 gün sonra silinir. Onaylananı isteğin üzerine sileriz.",
    ],
  // Review reports (slice 4): the owner's report of a review and the administration's list
  "Nismo imali ovog gosta": [
    "We never had this guest",
    "Diesen Gast hatten wir nie",
    "لم يكن لدينا هذا الضيف",
    "Bu misafiri hiç ağırlamadık",
  ],
  Uvreda: ["Insult", "Beleidigung", "إهانة", "Hakaret"],
  Konkurencija: ["Competitor", "Konkurrenz", "منافس", "Rakip"],
  "Zašto misliš da nije tačna": [
    "Why you think it is not true",
    "Warum du sie für unwahr hältst",
    "لماذا تعتقد أنه غير صحيح",
    "Neden doğru olmadığını düşünüyorsun",
  ],
  Objasni: ["Explain", "Erkläre", "اشرح", "Açıkla"],
  "Npr. obavijest o zatvaranju. Vidi samo administracija.": [
    "E.g. a closing notice. Only the administration sees it.",
    "Z. B. ein Hinweis auf die Schließung. Nur die Administration sieht ihn.",
    "مثلًا إشعار بالإغلاق. لا تراه إلا الإدارة.",
    "Örneğin kapalı olduğumuza dair bir duyuru. Yalnızca yönetim görür.",
  ],
  "Recenzija ostaje vidljiva dok administracija ne odluči. Lažna recenzija se uklanja.": [
    "The review stays visible until the administration decides. A false review is removed.",
    "Die Bewertung bleibt sichtbar, bis die Administration entscheidet. Eine falsche Bewertung wird entfernt.",
    "يبقى التقييم ظاهرًا حتى تقرر الإدارة. التقييم الكاذب يُزال.",
    "Değerlendirme, yönetim karar verene kadar görünür kalır. Sahte değerlendirme kaldırılır.",
  ],
  "Prijava je poslana administraciji.": [
    "The report was sent to the administration.",
    "Die Meldung wurde an die Administration gesendet.",
    "أُرسل البلاغ إلى الإدارة.",
    "Bildirim yönetime gönderildi.",
  ],
  "Prijava je poslana, ali prilog nije sačuvan.": [
    "The report was sent, but the attachment was not saved.",
    "Die Meldung wurde gesendet, aber der Anhang wurde nicht gespeichert.",
    "أُرسل البلاغ، لكن المرفق لم يُحفظ.",
    "Bildirim gönderildi ama ek kaydedilmedi.",
  ],
  "Ova recenzija je već prijavljena.": [
    "This review has already been reported.",
    "Diese Bewertung wurde bereits gemeldet.",
    "تم الإبلاغ عن هذا التقييم بالفعل.",
    "Bu değerlendirme zaten bildirildi.",
  ],
  "Recenzija više nije vidljiva.": [
    "The review is no longer visible.",
    "Die Bewertung ist nicht mehr sichtbar.",
    "لم يعد التقييم ظاهرًا.",
    "Değerlendirme artık görünmüyor.",
  ],
  "Prilog se dodaje najkasnije sat nakon prijave.": [
    "An attachment can be added up to an hour after the report.",
    "Ein Anhang kann bis eine Stunde nach der Meldung hinzugefügt werden.",
    "يُضاف المرفق خلال ساعة على الأكثر من البلاغ.",
    "Ek, bildirimden en geç bir saat sonra eklenebilir.",
  ],
  "Prijava poslana": ["Report sent", "Meldung gesendet", "أُرسل البلاغ", "Bildirim gönderildi"],
  "Recenzija ostaje": [
    "The review stays",
    "Die Bewertung bleibt",
    "يبقى التقييم",
    "Değerlendirme kalıyor",
  ],
  Pogledaj: ["View", "Ansehen", "عرض", "Görüntüle"],
  "Vlasnik: {reason}": [
    "Owner: {reason}",
    "Inhaber: {reason}",
    "المالك: {reason}",
    "Sahibi: {reason}",
  ],
  "Iz prijave, ne ide inspektoru": [
    "From the report, not sent to the inspector",
    "Aus der Meldung, geht nicht an den Inspektor",
    "من البلاغ، لا يُرسَل إلى المفتش",
    "Bildirimden, müfettişe gitmez",
  ],
  "Inspektor čita ovaj zadatak tačno kako je napisan.": [
    "The inspector reads this task exactly as written.",
    "Der Inspektor liest diese Aufgabe genau so, wie sie geschrieben ist.",
    "يقرأ المفتش هذه المهمة كما كُتبت تمامًا.",
    "Müfettiş bu görevi tam yazıldığı gibi okur.",
  ],
  "Administracija je uklonila recenziju. Razlog: {reason}": [
    "The administration removed the review. Reason: {reason}",
    "Die Administration hat die Bewertung entfernt. Grund: {reason}",
    "أزالت الإدارة التقييم. السبب: {reason}",
    "Yönetim değerlendirmeyi kaldırdı. Sebep: {reason}",
  ],
  "Prijave, inspekcija i opomene": [
    "Reports, inspections and warnings",
    "Meldungen, Inspektionen und Verwarnungen",
    "البلاغات والتفتيش والإنذارات",
    "Bildirimler, denetim ve uyarılar",
  ],
  "prijavu kršenja pravila vidi samo administracija; kod člana je prijava vezana za nalog. Inspektor dobija samo zadatak koji napiše administracija i nikad ne vidi ko je prijavio. Nalaz inspektora i fotografije s posjete, na kojima mogu biti i ljudi, vidi samo administracija. Opomena ostaje uz djelatnost i ne ističe; vlasnik za svaku opomenu i suspenziju dobija email s pravilom i opisom. Oznaku Inspektor, s gradovima koje pokriva, daje samo administracija.":
    [
      "only the administration sees a report of a rule breach; a member's report is linked to the account. The inspector gets only the task the administration writes and never sees who reported. Only the administration sees the inspector's finding and the visit photos, which may show people. A warning stays with the business and does not expire; for every warning and suspension the owner gets an email with the rule and a description. Only the administration gives the Inspector mark, with the cities it covers.",
      "eine Meldung eines Regelverstoßes sieht nur die Administration; bei einem Mitglied ist die Meldung mit dem Konto verknüpft. Der Inspektor erhält nur die Aufgabe, die die Administration schreibt, und sieht nie, wer gemeldet hat. Den Befund des Inspektors und die Fotos vom Besuch, auf denen auch Menschen zu sehen sein können, sieht nur die Administration. Eine Verwarnung bleibt beim Unternehmen und läuft nicht ab; für jede Verwarnung und Sperrung erhält der Inhaber eine E-Mail mit der Regel und einer Beschreibung. Die Kennzeichnung Inspektor, mit den Städten, die er abdeckt, vergibt nur die Administration.",
      "لا ترى بلاغ مخالفة القواعد إلا الإدارة؛ وبلاغ العضو مرتبط بحسابه. يتلقى المفتش فقط المهمة التي تكتبها الإدارة ولا يرى أبدًا من أرسل البلاغ. لا ترى نتيجة المفتش وصور الزيارة، التي قد يظهر فيها أشخاص، إلا الإدارة. يبقى الإنذار مع النشاط ولا تنتهي صلاحيته؛ ويتلقى المالك عن كل إنذار وكل تعليق بريدًا إلكترونيًا بالقاعدة والوصف. علامة المفتش، مع المدن التي يغطيها، تمنحها الإدارة وحدها.",
      "kural ihlali bildirimini yalnızca yönetim görür; üyenin bildirimi hesabına bağlıdır. Müfettiş yalnızca yönetimin yazdığı görevi alır ve bildirimi kimin yaptığını asla görmez. Müfettişin bulgusunu ve ziyaret fotoğraflarını, ki bunlarda insanlar da görünebilir, yalnızca yönetim görür. Uyarı işletmede kalır ve süresi dolmaz; işletme sahibi her uyarı ve askıya alma için kural ve açıklama içeren bir e-posta alır. Müfettiş işaretini, kapsadığı şehirlerle birlikte, yalnızca yönetim verir.",
    ],
  "Prijave, nalazi inspekcije s fotografijama i opomene: čuvamo ih kao evidenciju odluka, bez roka. Kad obrišeš nalog, tvoja prijava više nije vezana za tebe.":
    [
      "Reports, inspection findings with photos and warnings: we keep them as a record of decisions, with no time limit. When you delete your account, your report is no longer linked to you.",
      "Meldungen, Inspektionsbefunde mit Fotos und Verwarnungen: Wir bewahren sie als Nachweis der Entscheidungen ohne Frist auf. Wenn du dein Konto löschst, ist deine Meldung nicht mehr mit dir verknüpft.",
      "البلاغات ونتائج التفتيش مع الصور والإنذارات: نحتفظ بها سجلًا للقرارات دون مدة محددة. عند حذف حسابك، لا يبقى بلاغك مرتبطًا بك.",
      "Bildirimler, fotoğraflı denetim bulguları ve uyarılar: bunları karar kaydı olarak süresiz saklarız. Hesabını sildiğinde bildirimin artık seninle bağlantılı olmaz.",
    ],
  // The inspector page (2026-12-03): an ordinary member and an empty area.
};
