import type { Messages } from "./types";

// The wide web home (canvas Početna, approved 2026-12-01): hero, category tiles, featured
// mosaic and the nearby panel. Phones keep the phone home and its own texts.
export const webHome: Messages = {
  // The count over the title
  "{count} {count|djelatnost|djelatnosti} na AhiBizzu": [
    "{count} {count|business|businesses} on AhiBizz",
    "{count} {count|Betrieb|Betriebe} auf AhiBizz",
    "{count} {count|نشاط تجاري|أنشطة تجارية} على AhiBizz",
    "AhiBizz'de {count} işletme",
  ],
  "{count} {count|djelatnost|djelatnosti} u mjestu {place}": [
    "{count} {count|business|businesses} in {place}",
    "{count} {count|Betrieb|Betriebe} in {place}",
    "{count} {count|نشاط تجاري|أنشطة تجارية} في {place}",
    "{place} içinde {count} işletme",
  ],

  // Frequent searches under the search field
  "Često traženo": ["Popular searches", "Häufig gesucht", "عمليات بحث شائعة", "Sık aranan"],
  Frizer: ["Hairdresser", "Friseur", "مصفف شعر", "Kuaför"],
  Ćevapi: ["Ćevapi", "Ćevapi", "تشيفابي", "Ćevapi"],
  Mesnica: ["Butcher's", "Metzgerei", "ملحمة", "Kasap"],

  // The free slot beside the search
  "Slobodan termin danas": [
    "Free slot today",
    "Freier Termin heute",
    "موعد متاح اليوم",
    "Bugün boş randevu",
  ],

  // The search field's placeholder, as drawn
  "Restoran, frizer, automehaničar…": [
    "Restaurant, hairdresser, mechanic…",
    "Restaurant, Friseur, Kfz-Mechaniker…",
    "مطعم، حلاق، ميكانيكي سيارات…",
    "Restoran, kuaför, oto tamirci…",
  ],
};
