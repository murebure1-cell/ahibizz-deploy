import type { Messages } from "./types";

// The web home's cards and bands (canvas Početna web, 2026-12-01): the open status, the compact
// card's buttons, the rows' quiet lines, the "Za žene" band and the closing band.
export const homeCards: Messages = {
  "Otvara u {time}": [
    "Opens at {time}",
    "Öffnet um {time}",
    "يفتح الساعة {time}",
    "{time} itibarıyla açılır",
  ],
  Zakaži: ["Book", "Buchen", "احجز", "Randevu al"],
  "Svježe meso u mjestu {place}": [
    "Fresh meat in {place}",
    "Frisches Fleisch in {place}",
    "لحم طازج في {place}",
    "{place} içinde taze et",
  ],
  "Usluge koje primaju samo žene, sa ženskim osobljem. Oznaku postavlja vlasnik djelatnosti.": [
    "Services for women only, with female staff. The business owner sets this mark.",
    "Leistungen nur für Frauen, mit weiblichem Personal. Die Kennzeichnung setzt der Inhaber des Betriebs.",
    "خدمات للنساء فقط، بطاقم نسائي. يضع صاحب النشاط هذه العلامة.",
    "Yalnızca kadınlara, kadın personelle sunulan hizmetler. Bu işareti işletme sahibi koyar.",
  ],
};
