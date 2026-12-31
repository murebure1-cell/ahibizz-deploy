import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { CreditsScreen } from "../../../../components/billing/CreditsScreen";
import { hasAid } from "../../../../server/admin/aid";
import { getAuthService } from "../../../../server/auth/service";
import { type CreditsState, readCredits } from "../../../../server/billing/credits";
import { billingService } from "../../../../server/billing/http";
import { creditsExempt, readPurchaseFacts } from "../../../../server/billing/orders";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Ahi krediti", { robots: { index: false, follow: false } });

/**
 * "Ahi krediti": the member's balance, the packs and the history. Absent while billing is off,
 * while the three credit products are not set, in the Play edition, and for accounts that are
 * never charged. The page only decides who may see it; an order is created by the screen through
 * the interface, and what was paid is decided by the server alone.
 */
export default async function CreditsPage() {
  await requireOpen();
  const service = billingService();
  if (service === "off" || !service || !service.config.creditProducts) notFound();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent("/naplata/krediti")}`);
  const userId = session.user.id;
  let credits: CreditsState | null = null;
  try {
    const facts = await readPurchaseFacts(service.pool, userId, service.config);
    if (facts && !creditsExempt(facts))
      credits = await readCredits(service.pool, service.config, userId);
    if (credits && facts?.founder) credits = { ...credits, unlimited: true };
  } catch {
    credits = null;
  }
  if (!credits) notFound();
  const aid = await hasAid(service.pool, userId).catch(() => false);
  return (
    <main id="glavni-sadrzaj">
      <CreditsScreen accountId={userId} initial={credits} aid={aid} />
    </main>
  );
}
