import type { Messages } from "./types";

// Membership cards (board "Članske kartice", 2026-12-01): the card itself, "Moja članska
// kartica" and the card on a public profile. Package names are product names and stay as they are.
export const membership: Messages = {
  "Moja članska kartica": [
    "My membership card",
    "Meine Mitgliedskarte",
    "بطاقة عضويتي",
    "Üyelik kartım",
  ],
  Prednja: ["Front", "Vorderseite", "الوجه الأمامي", "Ön yüz"],
  Zadnja: ["Back", "Rückseite", "الوجه الخلفي", "Arka yüz"],
  "Broj člana": ["Member number", "Mitgliedsnummer", "رقم العضو", "Üye numarası"],
  "Uredi profil i fotografiju": [
    "Edit profile and photo",
    "Profil und Foto bearbeiten",
    "تعديل الملف الشخصي والصورة",
    "Profili ve fotoğrafı düzenle",
  ],
  "Član od": ["Member since", "Mitglied seit", "عضو منذ", "Üyelik başlangıcı"],
  "Prikaži QR": ["Show QR", "QR anzeigen", "اعرض رمز QR", "QR'ı göster"],
  "Podijeli profil": ["Share profile", "Profil teilen", "شارك الملف الشخصي", "Profili paylaş"],
  "Ovo je digitalna kartica.": [
    "This is a digital card.",
    "Das ist eine digitale Karte.",
    "هذه بطاقة رقمية.",
    "Bu dijital bir karttır.",
  ],
  "Tvoj profil nije javan. Dok ga ne učiniš javnim, QR kod i link vode na stranicu koju drugi ne mogu otvoriti.":
    [
      "Your profile is not public. Until you make it public, the QR code and the link lead to a page others cannot open.",
      "Dein Profil ist nicht öffentlich. Bis du es öffentlich machst, führen QR-Code und Link zu einer Seite, die andere nicht öffnen können.",
      "ملفك الشخصي ليس عامًا. إلى أن تجعله عامًا، يقود رمز QR والرابط إلى صفحة لا يستطيع الآخرون فتحها.",
      "Profilin herkese açık değil. Açık yapana kadar QR kod ve bağlantı, başkalarının açamadığı bir sayfaya gider.",
    ],
  "Podesi vidljivost profila": [
    "Set profile visibility",
    "Profilsichtbarkeit einstellen",
    "اضبط ظهور الملف الشخصي",
    "Profil görünürlüğünü ayarla",
  ],
  "Skeniraj QR kod i otvori profil": [
    "Scan the QR code to open the profile",
    "QR-Code scannen und Profil öffnen",
    "امسح رمز QR لفتح الملف الشخصي",
    "QR kodu tara, profili aç",
  ],
  POTPIS: ["SIGNATURE", "UNTERSCHRIFT", "التوقيع", "İMZA"],
  "ČLAN OD": ["MEMBER SINCE", "MITGLIED SEIT", "عضو منذ", "ÜYELİK TARİHİ"],
  "Kartica je članska kartica AhiBizz zajednice. Nije platna kartica.": [
    "This is a membership card of the AhiBizz community. It is not a payment card.",
    "Diese Karte ist eine Mitgliedskarte der AhiBizz-Gemeinschaft. Sie ist keine Zahlungskarte.",
    "هذه بطاقة عضوية في مجتمع AhiBizz. ليست بطاقة دفع.",
    "Bu kart AhiBizz topluluğunun üyelik kartıdır. Ödeme kartı değildir.",
  ],
  "Članska kartica {tier}, {name}, član od {year}.": [
    "{tier} membership card, {name}, member since {year}.",
    "Mitgliedskarte {tier}, {name}, Mitglied seit {year}.",
    "بطاقة عضوية {tier}، {name}، عضو منذ {year}.",
    "{tier} üyelik kartı, {name}, {year} yılından beri üye.",
  ],
  "QR kod koji otvara AhiBizz profil": [
    "QR code that opens the AhiBizz profile",
    "QR-Code, der das AhiBizz-Profil öffnet",
    "رمز QR يفتح الملف الشخصي على AhiBizz",
    "AhiBizz profilini açan QR kod",
  ],
  "Članska kartica": ["Membership card", "Mitgliedskarte", "بطاقة العضوية", "Üyelik kartı"],
  "Kartica trenutno nije dostupna. Osvježi stranicu ili pokušaj za nekoliko minuta.": [
    "The card is not available right now. Refresh the page or try again in a few minutes.",
    "Die Karte ist gerade nicht verfügbar. Lade die Seite neu oder versuche es in ein paar Minuten erneut.",
    "البطاقة غير متاحة حاليًا. حدّث الصفحة أو حاول مرة أخرى بعد بضع دقائق.",
    "Kart şu anda kullanılamıyor. Sayfayı yenile veya birkaç dakika sonra tekrar dene.",
  ],
  "Nalog administracije nema člansku karticu.": [
    "The administration account has no membership card.",
    "Das Verwaltungskonto hat keine Mitgliedskarte.",
    "حساب الإدارة ليس له بطاقة عضوية.",
    "Yönetim hesabının üyelik kartı yoktur.",
  ],
  "Pokaži kod: otvara tvoj AhiBizz profil.": [
    "Show the code: it opens your AhiBizz profile.",
    "Zeig den Code: er öffnet dein AhiBizz-Profil.",
    "اعرض الرمز: يفتح ملفك على AhiBizz.",
    "Kodu göster: AhiBizz profilini açar.",
  ],
};
