import type { Messages } from "./types";

// Poslovi (docs/PROIZVOD.md 9c, migration 0112): the names of an ad's and an application's
// values, the bell sentences and the two report subjects.
export const jobs: Messages = {
  "Puno radno vrijeme": ["Full time", "Vollzeit", "دوام كامل", "Tam zamanlı"],
  "Pola radnog vremena": ["Part time", "Teilzeit", "دوام جزئي", "Yarı zamanlı"],
  Vikendom: ["Weekends", "Am Wochenende", "في عطلة نهاية الأسبوع", "Hafta sonları"],
  Sezonski: ["Seasonal", "Saisonal", "موسمي", "Sezonluk"],
  "Bez iskustva": ["No experience needed", "Ohne Erfahrung", "بدون خبرة", "Deneyim gerekmez"],
  "Iskustvo je prednost": [
    "Experience is an advantage",
    "Erfahrung von Vorteil",
    "الخبرة ميزة",
    "Deneyim tercih sebebi",
  ],
  "Potrebno iskustvo": [
    "Experience required",
    "Erfahrung erforderlich",
    "الخبرة مطلوبة",
    "Deneyim gerekli",
  ],
  "U razgovoru": ["In conversation", "Im Gespräch", "قيد المحادثة", "Görüşülüyor"],
  "Nije izabrano": ["Not selected", "Nicht ausgewählt", "لم يتم الاختيار", "Seçilmedi"],
  "Povučena prijava": [
    "Application withdrawn",
    "Bewerbung zurückgezogen",
    "تم سحب الطلب",
    "Başvuru geri çekildi",
  ],
  "Nova prijava na oglas za posao": [
    "New application to your job ad",
    "Neue Bewerbung auf deine Stellenanzeige",
    "طلب جديد على إعلان الوظيفة",
    "İş ilanına yeni başvuru",
  ],
  "Poslodavac ti je odgovorio na prijavu": [
    "The employer answered your application",
    "Der Arbeitgeber hat auf deine Bewerbung geantwortet",
    "ردّ صاحب العمل على طلبك",
    "İşveren başvurunu yanıtladı",
  ],
  "Nisi izabran/a za ovaj posao": [
    "You were not selected for this job",
    "Du wurdest für diese Stelle nicht ausgewählt",
    "لم يتم اختيارك لهذه الوظيفة",
    "Bu iş için seçilmedin",
  ],
  "Oglas za posao je sakriven": [
    "The job ad was hidden",
    "Die Stellenanzeige wurde ausgeblendet",
    "تم إخفاء إعلان الوظيفة",
    "İş ilanı gizlendi",
  ],
  "Oglas za posao": ["Job ad", "Stellenanzeige", "إعلان وظيفة", "İş ilanı"],
  "Profil za posao": ["Job profile", "Jobprofil", "الملف الوظيفي", "İş profili"],
};
