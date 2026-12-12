import type { Messages } from "./types";

// The trial app (docs/handover/PROBA.md): the small label beside the logo, shown only while
// AHIBIZZ_PROBA=1 is set on the server.
export const proba: Messages = {
  Proba: ["Trial", "Test", "تجربة", "Deneme"],

  // The trial app's checkout (part 7): the panel that stands where Dodo's frame stands on the
  // live app, its page, and the line under "Plaćeno". Shown only on the trial app without Dodo
  // settings of its own.
  "Probno plaćanje": ["Trial payment", "Probezahlung", "دفع تجريبي", "Deneme ödemesi"],
  "Ništa se ne naplaćuje": [
    "Nothing is charged",
    "Es wird nichts abgebucht",
    "لا يُخصم أي مبلغ",
    "Hiçbir ücret alınmaz",
  ],
  "Na živoj aplikaciji ovdje stoji okvir Dodo Payments s poljima za karticu. U probi ne unosiš karticu, nego biraš kako plaćanje završava.":
    [
      "On the live app, the Dodo Payments frame with the card fields stands here. In the trial you enter no card; you choose how the payment ends.",
      "In der Live-App steht hier der Rahmen von Dodo Payments mit den Kartenfeldern. In der Probe gibst du keine Karte ein, sondern wählst, wie die Zahlung ausgeht.",
      "في التطبيق الفعلي يظهر هنا إطار Dodo Payments مع حقول البطاقة. في التجربة لا تُدخل أي بطاقة، بل تختار كيف ينتهي الدفع.",
      "Canlı uygulamada burada kart alanlarıyla Dodo Payments çerçevesi durur. Denemede kart girmezsin; ödemenin nasıl biteceğini seçersin.",
    ],
  "Danas, dok traje besplatni period": [
    "Today, while the free period lasts",
    "Heute, solange der kostenlose Zeitraum läuft",
    "اليوم، ما دامت الفترة المجانية مستمرة",
    "Bugün, ücretsiz dönem sürerken",
  ],
  "Plati (proba)": ["Pay (trial)", "Bezahlen (Probe)", "ادفع (تجربة)", "Öde (deneme)"],
  "Kartica odbijena (proba)": [
    "Card declined (trial)",
    "Karte abgelehnt (Probe)",
    "البطاقة مرفوضة (تجربة)",
    "Kart reddedildi (deneme)",
  ],
  "Probno plaćanje je prošlo. Ništa nije naplaćeno.": [
    "The trial payment went through. Nothing was charged.",
    "Die Probezahlung ist durchgegangen. Es wurde nichts abgebucht.",
    "تمّ الدفع التجريبي. لم يُخصم أي مبلغ.",
    "Deneme ödemesi geçti. Hiçbir ücret alınmadı.",
  ],
  "Probna kartica je odbijena. Ništa nije naplaćeno.": [
    "The trial card was declined. Nothing was charged.",
    "Die Probekarte wurde abgelehnt. Es wurde nichts abgebucht.",
    "رُفضت البطاقة التجريبية. لم يُخصم أي مبلغ.",
    "Deneme kartı reddedildi. Hiçbir ücret alınmadı.",
  ],
  "Uz probnu članarinu se upisuje probna kartica Visa •••• 4242, da vidiš kako stoji na ekranu „Moja članarina”.":
    [
      "A trial card, Visa •••• 4242, is recorded with the trial membership, so you can see how it looks on the “My membership” screen.",
      "Mit der Probemitgliedschaft wird die Probekarte Visa •••• 4242 eingetragen, damit du siehst, wie sie auf dem Bildschirm „Meine Mitgliedschaft“ aussieht.",
      "تُسجَّل مع العضوية التجريبية بطاقة تجريبية Visa •••• 4242، لترى كيف تظهر في شاشة «عضويتي».",
      "Deneme üyeliğiyle birlikte deneme kartı Visa •••• 4242 kaydedilir; böylece “Üyeliğim” ekranında nasıl durduğunu görürsün.",
    ],
  "Novac nije skinut i račun nije poslan. Na živoj aplikaciji račun šalje Dodo Payments.": [
    "No money was taken and no invoice was sent. On the live app, Dodo Payments sends the invoice.",
    "Es wurde kein Geld abgebucht und keine Rechnung verschickt. In der Live-App verschickt Dodo Payments die Rechnung.",
    "لم يُخصم أي مبلغ ولم تُرسل أي فاتورة. في التطبيق الفعلي تُرسل Dodo Payments الفاتورة.",
    "Para çekilmedi ve fatura gönderilmedi. Canlı uygulamada faturayı Dodo Payments gönderir.",
  ],
};
