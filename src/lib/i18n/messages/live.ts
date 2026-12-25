import type { Messages } from "./types";

// "AhiBizz uživo": the globe with the numbers that roll (2026-12-25). The noun under a number has
// a key for each Bosnian form; the other languages repeat theirs where the form does not change.
const members = ["members", "Mitglieder", "أعضاء", "üye"] as const;
const on = [
  "members on AhiBizz",
  "Mitglieder auf AhiBizz",
  "أعضاء على AhiBizz",
  "AhiBizz üyesi",
] as const;
const cities = ["cities", "Städte", "مدن", "şehir"] as const;
export const live: Messages = {
  "AhiBizz uživo": ["AhiBizz live", "AhiBizz live", "AhiBizz مباشر", "AhiBizz canlı"],
  Uživo: ["Live", "Live", "مباشر", "Canlı"],
  "Uživo na AhiBizzu": [
    "Live on AhiBizz",
    "Live auf AhiBizz",
    "مباشر على AhiBizz",
    "AhiBizz'de canlı",
  ],
  "član na AhiBizzu": [
    "member on AhiBizz",
    "Mitglied auf AhiBizz",
    "عضو على AhiBizz",
    "AhiBizz üyesi",
  ],
  "člana na AhiBizzu": [...on],
  "članova na AhiBizzu": [...on],
  član: ["member", "Mitglied", "عضو", "üye"],
  člana: [...members],
  članova: [...members],
  djelatnost: ["business", "Betrieb", "عمل", "işletme"],
  grad: ["city", "Stadt", "مدينة", "şehir"],
  grada: [...cities],
  gradova: [...cities],
  država: ["countries", "Länder", "دول", "ülke"],
  "Nova djelatnost": ["New business", "Neuer Betrieb", "نشاط جديد", "Yeni işletme"],
  "Novi član": ["New member", "Neues Mitglied", "عضو جديد", "Yeni üye"],
  "Još {count} djelatnost": [
    "{count} more business",
    "Noch {count} Betrieb",
    "بقي نشاط {count}",
    "{count} işletme daha",
  ],
  "Još {count} djelatnosti": [
    "{count} more businesses",
    "Noch {count} Betriebe",
    "بقي {count} من الأنشطة",
    "{count} işletme daha",
  ],
  "do {goal}": ["to {goal}", "bis {goal}", "للوصول إلى {goal}", "hedef {goal}"],
};
