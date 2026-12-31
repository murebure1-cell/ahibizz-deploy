import type { Messages } from "./types";

// Glasovne poruke (migration 0144): the recorder, the message in its bubble and what may go wrong.
export const voice: Messages = {
  "Glasovna poruka": ["Voice message", "Sprachnachricht", "رسالة صوتية", "Sesli mesaj"],
  "Snimi glasovnu poruku": [
    "Record a voice message",
    "Sprachnachricht aufnehmen",
    "سجّل رسالة صوتية",
    "Sesli mesaj kaydet",
  ],
  "Snimam glasovnu poruku": [
    "Recording a voice message",
    "Sprachnachricht wird aufgenommen",
    "جارٍ تسجيل رسالة صوتية",
    "Sesli mesaj kaydediliyor",
  ],
  "Pošalji glasovnu poruku": [
    "Send the voice message",
    "Sprachnachricht senden",
    "أرسل الرسالة الصوتية",
    "Sesli mesajı gönder",
  ],
  "Odbaci snimak": ["Discard the recording", "Aufnahme verwerfen", "تجاهل التسجيل", "Kaydı sil"],
  "Pusti glasovnu poruku": [
    "Play the voice message",
    "Sprachnachricht abspielen",
    "شغّل الرسالة الصوتية",
    "Sesli mesajı oynat",
  ],
  Pauziraj: ["Pause", "Pausieren", "إيقاف مؤقت", "Duraklat"],
  "Glasovna poruka se ne može pustiti. Pokušaj ponovo.": [
    "The voice message can't be played. Try again.",
    "Die Sprachnachricht kann nicht abgespielt werden. Versuche es erneut.",
    "لا يمكن تشغيل الرسالة الصوتية. حاول مرة أخرى.",
    "Sesli mesaj oynatılamıyor. Tekrar dene.",
  ],
  "Snimak je prekratak. Snimi ponovo.": [
    "The recording is too short. Record it again.",
    "Die Aufnahme ist zu kurz. Nimm sie noch einmal auf.",
    "التسجيل قصير جدًا. سجّل مرة أخرى.",
    "Kayıt çok kısa. Yeniden kaydet.",
  ],
  "Mikrofon nije dopušten. Dopusti ga u postavkama preglednika pa pokušaj ponovo.": [
    "The microphone isn't allowed. Allow it in your browser settings, then try again.",
    "Das Mikrofon ist nicht erlaubt. Erlaube es in den Browsereinstellungen und versuche es erneut.",
    "الميكروفون غير مسموح به. اسمح به في إعدادات المتصفح ثم حاول مرة أخرى.",
    "Mikrofona izin verilmedi. Tarayıcı ayarlarından izin ver, sonra tekrar dene.",
  ],
  "Mikrofon trenutno nije dostupan. Provjeri ga pa pokušaj ponovo.": [
    "The microphone isn't available right now. Check it, then try again.",
    "Das Mikrofon ist gerade nicht verfügbar. Prüfe es und versuche es erneut.",
    "الميكروفون غير متاح حاليًا. تحقّق منه ثم حاول مرة أخرى.",
    "Mikrofon şu anda kullanılamıyor. Kontrol edip tekrar dene.",
  ],
  "Glasovne poruke čuju samo učesnici razgovora. Mikrofon se koristi samo dok snimaš poruku. Snimak se briše kad obrišeš poruku ili nalog; ako je razgovor prije toga prijavljen, kopija obrisane poruke ostaje uz prijavu.":
    [
      "Only the people in the conversation can hear voice messages. The microphone is used only while you record a message. The recording is deleted when you delete the message or your account; if the conversation was reported before that, a copy of the deleted message stays with the report.",
      "Sprachnachrichten hören nur die Teilnehmer des Gesprächs. Das Mikrofon wird nur verwendet, während du eine Nachricht aufnimmst. Die Aufnahme wird gelöscht, wenn du die Nachricht oder dein Konto löschst; wurde das Gespräch vorher gemeldet, bleibt eine Kopie der gelöschten Nachricht bei der Meldung.",
      "لا يسمع الرسائل الصوتية إلا المشاركون في المحادثة. يُستخدم الميكروفون فقط أثناء تسجيل الرسالة. يُحذف التسجيل عندما تحذف الرسالة أو حسابك؛ وإذا كان قد أُبلغ عن المحادثة قبل ذلك، تبقى نسخة من الرسالة المحذوفة مع البلاغ.",
      "Sesli mesajları yalnızca sohbettekiler duyabilir. Mikrofon yalnızca mesaj kaydederken kullanılır. Mesajı veya hesabını sildiğinde kayıt da silinir; sohbet daha önce şikâyet edildiyse silinen mesajın bir kopyası şikâyetle birlikte kalır.",
    ],
};
