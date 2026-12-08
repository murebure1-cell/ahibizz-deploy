import type { Locale } from "./locales";

/*
 * The root error page's five texts in each language, written out here: the whole catalogue would otherwise
 * travel to every browser with that page. tests/i18n.test.ts keeps them equal to
 * the catalogue.
 */
export const errorMessages: Partial<Record<Locale, Record<string, string>>> = {
  en: {
    "Nešto nije u redu": "Something went wrong",
    "Nismo uspjeli učitati stranicu. Tvoji podaci su sigurni.":
      "We could not load the page. Your data is safe.",
    "AhiBizz — početna": "AhiBizz — home",
    "Pokušaj ponovo": "Try again",
    "Piši podršci": "Write to support",
  },
  de: {
    "Nešto nije u redu": "Etwas ist schiefgelaufen",
    "Nismo uspjeli učitati stranicu. Tvoji podaci su sigurni.":
      "Wir konnten die Seite nicht laden. Deine Daten sind sicher.",
    "AhiBizz — početna": "AhiBizz — Startseite",
    "Pokušaj ponovo": "Erneut versuchen",
    "Piši podršci": "Support schreiben",
  },
  ar: {
    "Nešto nije u redu": "حدث خطأ ما",
    "Nismo uspjeli učitati stranicu. Tvoji podaci su sigurni.":
      "لم نتمكن من تحميل الصفحة. بياناتك في أمان.",
    "AhiBizz — početna": "AhiBizz — الرئيسية",
    "Pokušaj ponovo": "حاول مرة أخرى",
    "Piši podršci": "راسل الدعم",
  },
  tr: {
    "Nešto nije u redu": "Bir şeyler ters gitti",
    "Nismo uspjeli učitati stranicu. Tvoji podaci su sigurni.":
      "Sayfayı yükleyemedik. Verilerin güvende.",
    "AhiBizz — početna": "AhiBizz — ana sayfa",
    "Pokušaj ponovo": "Tekrar dene",
    "Piši podršci": "Desteğe yaz",
  },
};
