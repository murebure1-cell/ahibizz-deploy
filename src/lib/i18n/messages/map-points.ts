import type { Messages } from "./types";

// "Tačke na mapi": the administration's screen that sets the map point of published businesses
// from the exact address they state.
export const mapPoints: Messages = {
  "Tačke na mapi": ["Map points", "Kartenpunkte", "نقاط الخريطة", "Harita noktaları"],
  "Objavljene djelatnosti s adresom, a bez tačke na mapi. Tačku dobija samo ona čija je adresa tačna: ulica i kućni broj u navedenom gradu.":
    [
      "Published businesses with an address and no point on the map. Only one with an exact address gets a point: a street and a house number in the stated city.",
      "Veröffentlichte Betriebe mit Adresse, aber ohne Punkt auf der Karte. Einen Punkt bekommt nur, wessen Adresse genau ist: Straße und Hausnummer in der angegebenen Stadt.",
      "أنشطة منشورة لها عنوان وليست لها نقطة على الخريطة. تحصل على نقطة فقط التي عنوانها دقيق: شارع ورقم مبنى في المدينة المذكورة.",
      "Adresi olan ama haritada noktası olmayan yayımlanmış işletmeler. Yalnızca adresi kesin olan nokta alır: belirtilen şehirde sokak ve kapı numarası.",
    ],
  "Učitavamo djelatnosti…": [
    "Loading businesses…",
    "Betriebe werden geladen…",
    "جارٍ تحميل الأنشطة…",
    "İşletmeler yükleniyor…",
  ],
  "Tražimo adrese: {done} od {total}…": [
    "Looking up addresses: {done} of {total}…",
    "Adressen werden gesucht: {done} von {total}…",
    "جارٍ البحث عن العناوين: {done} من {total}…",
    "Adresler aranıyor: {done} / {total}…",
  ],
  "Prikazano je prvih 200. Ostale se vide nakon nove provjere.": [
    "The first 200 are shown. The rest appear after a new check.",
    "Die ersten 200 werden angezeigt. Die übrigen erscheinen nach einer neuen Prüfung.",
    "تُعرض أول 200. يظهر الباقي بعد فحص جديد.",
    "İlk 200 gösteriliyor. Diğerleri yeni bir kontrolden sonra görünür.",
  ],
  "Nema objavljenih djelatnosti s adresom, a bez tačke na mapi.": [
    "There are no published businesses with an address and no point on the map.",
    "Es gibt keine veröffentlichten Betriebe mit Adresse, aber ohne Punkt auf der Karte.",
    "لا توجد أنشطة منشورة لها عنوان وليست لها نقطة على الخريطة.",
    "Adresi olup haritada noktası olmayan yayımlanmış işletme yok.",
  ],

  // The two groups
  "Tačna adresa — bit će postavljeno ({count})": [
    "Exact address — will be set ({count})",
    "Genaue Adresse — wird gesetzt ({count})",
    "عنوان دقيق — سيُحدَّد ({count})",
    "Kesin adres — ayarlanacak ({count})",
  ],
  "Nije tačno — ne postavlja se ({count})": [
    "Not exact — not set ({count})",
    "Nicht genau — wird nicht gesetzt ({count})",
    "غير دقيق — لا يُحدَّد ({count})",
    "Kesin değil — ayarlanmıyor ({count})",
  ],
  "Pronađeno:": ["Found:", "Gefunden:", "تم العثور على:", "Bulunan:"],
  "Pogledaj na mapi": [
    "View on the map",
    "Auf der Karte ansehen",
    "عرض على الخريطة",
    "Haritada gör",
  ],
  "Postavi tačku: {title}": [
    "Set the point: {title}",
    "Punkt setzen: {title}",
    "تحديد النقطة: {title}",
    "Noktayı ayarla: {title}",
  ],

  // Why an address is not exact
  "U adresi nema kućnog broja": [
    "The address has no house number",
    "Die Adresse hat keine Hausnummer",
    "العنوان بلا رقم مبنى",
    "Adreste kapı numarası yok",
  ],
  "U adresi nema ulice": [
    "The address has no street",
    "Die Adresse hat keine Straße",
    "العنوان بلا شارع",
    "Adreste sokak yok",
  ],
  "Djelatnost nema upisan grad": [
    "The business states no city",
    "Beim Betrieb ist keine Stadt eingetragen",
    "لم تُذكر مدينة للنشاط",
    "İşletmede şehir yazılı değil",
  ],
  "Adresa nije pronađena": [
    "The address was not found",
    "Die Adresse wurde nicht gefunden",
    "لم يُعثر على العنوان",
    "Adres bulunamadı",
  ],
  "Pronađeno je samo mjesto, ne adresa": [
    "Only the place was found, not the address",
    "Nur der Ort wurde gefunden, nicht die Adresse",
    "عُثر على المكان فقط، لا على العنوان",
    "Yalnızca yer bulundu, adres değil",
  ],
  "Pronađena je samo ulica, bez kućnog broja": [
    "Only the street was found, without the house number",
    "Nur die Straße wurde gefunden, ohne Hausnummer",
    "عُثر على الشارع فقط، دون رقم المبنى",
    "Yalnızca sokak bulundu, kapı numarası yok",
  ],
  "Adresa je pronađena samo približno": [
    "The address was found only approximately",
    "Die Adresse wurde nur ungefähr gefunden",
    "عُثر على العنوان بشكل تقريبي فقط",
    "Adres yalnızca yaklaşık olarak bulundu",
  ],
  "Adresa se samo djelimično podudara": [
    "The address matches only partly",
    "Die Adresse stimmt nur teilweise überein",
    "العنوان مطابق جزئيًا فقط",
    "Adres yalnızca kısmen eşleşiyor",
  ],
  "do kuće": ["to the house", "bis zum Haus", "حتى المبنى", "binaya kadar"],
  "procijenjeno duž ulice": [
    "estimated along the street",
    "entlang der Straße geschätzt",
    "مُقدَّر على امتداد الشارع",
    "sokak boyunca tahmini",
  ],
  "Grad se ne podudara": [
    "The city does not match",
    "Die Stadt stimmt nicht überein",
    "المدينة غير مطابقة",
    "Şehir eşleşmiyor",
  ],
  "Država se ne podudara": [
    "The country does not match",
    "Das Land stimmt nicht überein",
    "الدولة غير مطابقة",
    "Ülke eşleşmiyor",
  ],
  "Pretraga adresa nije odgovorila": [
    "The address search did not answer",
    "Die Adresssuche hat nicht geantwortet",
    "لم يستجب بحث العناوين",
    "Adres araması yanıt vermedi",
  ],

  // Setting the points
  "Postavljanje tačaka": [
    "Setting the points",
    "Punkte setzen",
    "تحديد النقاط",
    "Noktaları ayarlama",
  ],
  "Potvrđujem: označenim djelatnostima postavlja se tačka na mapi s pronađene adrese. Vlasnik je kasnije može pomjeriti.":
    [
      "I confirm: the ticked businesses get a point on the map from the address found. The owner can move it later.",
      "Ich bestätige: Die markierten Betriebe erhalten einen Punkt auf der Karte von der gefundenen Adresse. Der Inhaber kann ihn später verschieben.",
      "أؤكد: تُحدَّد للأنشطة المختارة نقطة على الخريطة من العنوان الذي عُثر عليه. يمكن للمالك نقلها لاحقًا.",
      "Onaylıyorum: işaretli işletmelere bulunan adresten haritada nokta konur. Sahibi daha sonra taşıyabilir.",
    ],
  "Postavi tačke ({count})": [
    "Set the points ({count})",
    "Punkte setzen ({count})",
    "تحديد النقاط ({count})",
    "Noktaları ayarla ({count})",
  ],
  "Postavljamo tačke…": [
    "Setting the points…",
    "Punkte werden gesetzt…",
    "جارٍ تحديد النقاط…",
    "Noktalar ayarlanıyor…",
  ],
  "Ne šalje se nijedan email i ne dodjeljuje nijedna oznaka.": [
    "No e-mail is sent and no mark is given.",
    "Es wird keine E-Mail gesendet und kein Kennzeichen vergeben.",
    "لا يُرسل أي بريد إلكتروني ولا تُمنح أي علامة.",
    "Hiçbir e-posta gönderilmez ve hiçbir işaret verilmez.",
  ],
  "Provjeri ponovo": ["Check again", "Erneut prüfen", "افحص مجددًا", "Yeniden kontrol et"],

  // The result
  Rezultat: ["Result", "Ergebnis", "النتيجة", "Sonuç"],
  Postavljeno: ["Set", "Gesetzt", "تم التحديد", "Ayarlandı"],
  "Već ima tačku": [
    "Already has a point",
    "Hat bereits einen Punkt",
    "لديه نقطة بالفعل",
    "Zaten bir noktası var",
  ],
  "Djelatnost je u međuvremenu izmijenjena": [
    "The business was changed in the meantime",
    "Der Betrieb wurde inzwischen geändert",
    "تم تعديل النشاط في هذه الأثناء",
    "İşletme bu arada değiştirildi",
  ],
  "Više nije objavljena": [
    "No longer published",
    "Nicht mehr veröffentlicht",
    "لم يعد منشورًا",
    "Artık yayımda değil",
  ],
  "Više nema adresu": [
    "No longer has an address",
    "Hat keine Adresse mehr",
    "لم يعد له عنوان",
    "Artık adresi yok",
  ],
  "Izmjene vlasnika čekaju pregled": [
    "The owner's changes are waiting for review",
    "Änderungen des Inhabers warten auf Prüfung",
    "تعديلات المالك بانتظار المراجعة",
    "Sahibin değişiklikleri inceleme bekliyor",
  ],
  "Djelatnost više ne postoji": [
    "The business no longer exists",
    "Der Betrieb existiert nicht mehr",
    "النشاط لم يعد موجودًا",
    "İşletme artık yok",
  ],
};
