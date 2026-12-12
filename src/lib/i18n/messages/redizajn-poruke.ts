import type { Messages } from "./types";

// Texts for a photo in a message and the mark "Pročitano" (the owner's decision of 2026-12-12).
export const redizajnPoruke: Messages = {
  // Oznaka ispod vlastite poruke
  Pročitano: ["Read", "Gelesen", "تمت القراءة", "Okundu"],
  // Fotografija u razgovoru
  "Tvoja fotografija": ["Your photo", "Dein Foto", "صورتك", "Senin fotoğrafın"],
  "Fotografija od {name}": [
    "Photo from {name}",
    "Foto von {name}",
    "صورة من {name}",
    "{name} tarafından gönderilen fotoğraf",
  ],
  "Otvori fotografiju": ["Open photo", "Foto öffnen", "افتح الصورة", "Fotoğrafı aç"],
  "Zatvori fotografiju": ["Close photo", "Foto schließen", "أغلق الصورة", "Fotoğrafı kapat"],
  // Fotografija prije slanja
  "Izabrana fotografija": [
    "Selected photo",
    "Ausgewähltes Foto",
    "الصورة المختارة",
    "Seçilen fotoğraf",
  ],
  "Šaljem fotografiju…": [
    "Sending photo…",
    "Foto wird gesendet…",
    "جارٍ إرسال الصورة…",
    "Fotoğraf gönderiliyor…",
  ],
  "Fotografija nije poslana. Pokušaj ponovo.": [
    "The photo was not sent. Try again.",
    "Das Foto wurde nicht gesendet. Versuch es noch einmal.",
    "لم تُرسل الصورة. حاول مرة أخرى.",
    "Fotoğraf gönderilmedi. Tekrar dene.",
  ],
  // Kartica „Poruke” na početnoj
  "{name}: fotografija": ["{name}: photo", "{name}: Foto", "{name}: صورة", "{name}: fotoğraf"],
};
