import type { Messages } from "./types";

// A reported conversation, read by the administration (the owner's decision of 2026-12-12:
// "Smije li administracija vidjeti prijavljeni razgovor? – da"): what the person is told before
// she sends the report, the sentence on "Privatnost", and the administration's read-only screen.
export const reportedConversation: Messages = {
  "Kad pošalješ prijavu, administracija AhiBizza može pročitati ovaj razgovor, s porukama i fotografijama obje strane, dok prijavu ne obradi.":
    [
      "Once you send the report, the AhiBizz administration can read this conversation, with the messages and photos of both sides, until it has handled the report.",
      "Sobald du die Meldung sendest, kann die AhiBizz-Administration dieses Gespräch mit den Nachrichten und Fotos beider Seiten lesen, bis sie die Meldung bearbeitet hat.",
      "عند إرسال البلاغ، يمكن لإدارة AhiBizz قراءة هذه المحادثة برسائل وصور الطرفين إلى أن تعالج البلاغ.",
      "Bildirimi gönderdiğinde AhiBizz yönetimi, bildirimi sonuçlandırana kadar bu sohbeti iki tarafın mesajları ve fotoğraflarıyla okuyabilir.",
    ],
  "Izuzetak je prijavljen razgovor: kad ga neko od učesnika prijavi, administracija AhiBizza može pročitati taj razgovor, s porukama i fotografijama obje strane, dok prijavu ne obradi. U razgovor ne može pisati niti iz njega brisati, a svako otvaranje se bilježi.":
    [
      "The exception is a reported conversation: when one of the people in it reports it, the AhiBizz administration can read that conversation, with the messages and photos of both sides, until it has handled the report. It cannot write in the conversation or delete from it, and every opening is recorded.",
      "Die Ausnahme ist ein gemeldetes Gespräch: Meldet es einer der Teilnehmer, kann die AhiBizz-Administration dieses Gespräch mit den Nachrichten und Fotos beider Seiten lesen, bis sie die Meldung bearbeitet hat. Sie kann im Gespräch weder schreiben noch etwas löschen, und jedes Öffnen wird festgehalten.",
      "الاستثناء هو المحادثة المبلَّغ عنها: عندما يبلّغ عنها أحد أطرافها، يمكن لإدارة AhiBizz قراءة تلك المحادثة برسائل وصور الطرفين إلى أن تعالج البلاغ. لا يمكنها الكتابة في المحادثة ولا الحذف منها، ويُسجَّل كل فتح لها.",
      "İstisna, bildirilen sohbettir: sohbetteki kişilerden biri onu bildirdiğinde AhiBizz yönetimi, bildirimi sonuçlandırana kadar o sohbeti iki tarafın mesajları ve fotoğraflarıyla okuyabilir. Sohbete yazamaz, sohbetten bir şey silemez ve her açılış kaydedilir.",
    ],
  "Prijavljeni razgovor": [
    "Reported conversation",
    "Gemeldetes Gespräch",
    "المحادثة المبلَّغ عنها",
    "Bildirilen sohbet",
  ],
  "Samo za čitanje. Otvoren iz prijave.": [
    "Read only. Opened from the report.",
    "Nur lesen. Aus der Meldung geöffnet.",
    "للقراءة فقط. فُتحت من البلاغ.",
    "Yalnızca okunur. Bildirimden açıldı.",
  ],
  "Razgovor trenutno nije dostupan.": [
    "The conversation is not available right now.",
    "Das Gespräch ist gerade nicht verfügbar.",
    "المحادثة غير متاحة حاليًا.",
    "Sohbet şu anda kullanılamıyor.",
  ],
  "Ovaj razgovor vidiš samo zato što ga je prijavila osoba koja u njemu učestvuje. Možeš ga samo čitati. Svako otvaranje se bilježi.":
    [
      "You see this conversation only because a person who takes part in it reported it. You can only read it. Every opening is recorded.",
      "Du siehst dieses Gespräch nur, weil eine daran beteiligte Person es gemeldet hat. Du kannst es nur lesen. Jedes Öffnen wird festgehalten.",
      "ترى هذه المحادثة فقط لأن أحد أطرافها بلّغ عنها. يمكنك قراءتها فقط. يُسجَّل كل فتح لها.",
      "Bu sohbeti yalnızca sohbete katılan bir kişi bildirdiği için görüyorsun. Onu yalnızca okuyabilirsin. Her açılış kaydedilir.",
    ],
  "Druga strana": ["The other side", "Die andere Seite", "الطرف الآخر", "Diğer taraf"],
  Prijavljeno: ["Reported", "Gemeldet", "تاريخ البلاغ", "Bildirildi"],
  "U ovom razgovoru nema poruka.": [
    "There are no messages in this conversation.",
    "In diesem Gespräch gibt es keine Nachrichten.",
    "لا توجد رسائل في هذه المحادثة.",
    "Bu sohbette mesaj yok.",
  ],
  "U njemu još niko nije pisao.": [
    "Nobody has written in it yet.",
    "Darin hat noch niemand geschrieben.",
    "لم يكتب فيها أحد بعد.",
    "Henüz kimse yazmadı.",
  ],
  "Podnosi prijavu": ["Sent the report", "Hat gemeldet", "صاحب البلاغ", "Bildiren"],
  "Fotografija u poruci": [
    "Photo in the message",
    "Foto in der Nachricht",
    "صورة في الرسالة",
    "Mesajdaki fotoğraf",
  ],
  "Otvori prijavljeni razgovor": [
    "Open the reported conversation",
    "Gemeldetes Gespräch öffnen",
    "فتح المحادثة المبلَّغ عنها",
    "Bildirilen sohbeti aç",
  ],
  "Razgovor se otvara samo za čitanje. Svako otvaranje se bilježi.": [
    "The conversation opens for reading only. Every opening is recorded.",
    "Das Gespräch wird nur zum Lesen geöffnet. Jedes Öffnen wird festgehalten.",
    "تُفتح المحادثة للقراءة فقط. يُسجَّل كل فتح لها.",
    "Sohbet yalnızca okumak için açılır. Her açılış kaydedilir.",
  ],
};
