import { createHash } from "node:crypto";
import { sendKey } from "./admin-message";
import { getMessagingService, type MessagingService } from "./messaging";

/** One key for a business for good: published a second time, the first message's receipt comes back. */
function welcomeKey(businessId: string): string {
  const hex = createHash("sha256").update(`welcome:${businessId.toLowerCase()}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((Number.parseInt(hex[16] ?? "0", 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export const welcomeText = (title: string) =>
  `Selam alejkum, dobro došli na AhiBizz!

„${title}” je od danas vidljiva svima. U aplikaciji prvih dana nosi etiketu „Novo”, da vas ljudi lakše primijete.

Prve recenzije pišu vaši klijenti. U aplikaciji, pod Moje djelatnosti, kliknite „Zamoli klijenta” i pošaljite im gotovu poruku. Za njih je to minuta.

Želimo vam puno zadovoljnih mušterija i uspješan rad.`;

/**
 * The administration's greeting to the owner of a business it has just published, in the ordinary
 * conversation with that business and in the administrator's own session: blocks and limits apply,
 * and a business of the administration itself gets none. Once per business.
 */
export async function welcomeOwner(
  headers: Headers,
  business: { id: string; title: string },
  messaging: Pick<MessagingService, "open" | "send"> | null = getMessagingService(),
) {
  if (!messaging) return;
  const key = welcomeKey(business.id);
  const { threadId } = await messaging.open(
    headers,
    { kind: "business", targetId: business.id },
    key,
  );
  await messaging.send(headers, threadId, { body: welcomeText(business.title) }, sendKey(key));
}
