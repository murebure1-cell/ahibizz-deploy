import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SponsoredScreen } from "../../../../components/billing/SponsoredScreen";
import { sponsoredPath } from "../../../../lib/sponsored";
import { getAuthService } from "../../../../server/auth/service";
import { billingService } from "../../../../server/billing/http";
import { creditsExempt, readPurchaseFacts } from "../../../../server/billing/orders";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { readSponsoredState, type SponsoredState } from "../../../../server/promotions/sponsored";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Sponzorisano", {
  robots: { index: false, follow: false },
});

/**
 * "Sponzorisano" for an owner: the balance of Ahi credits, the four places of one published
 * business and switching a place on. Absent wherever "Ahi krediti" is absent (billing off, the
 * credit products not set, the Play edition, the administration).
 */
export default async function SponsoredPage({
  searchParams,
}: {
  searchParams: Promise<{ djelatnost?: string | string[] }>;
}) {
  await requireOpen();
  const service = billingService();
  if (service === "off" || !service || !service.config.creditProducts) notFound();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(sponsoredPath)}`);
  const userId = session.user.id;
  const asked = (await searchParams).djelatnost;
  let state: SponsoredState | null = null;
  try {
    const facts = await readPurchaseFacts(service.pool, userId, service.config);
    if (facts && !creditsExempt(facts))
      state = await readSponsoredState(
        service.pool,
        service.config.mode,
        userId,
        typeof asked === "string" ? asked : null,
        new Date(),
      );
    if (state && facts?.founder) state = { ...state, unlimited: true };
  } catch {
    state = null;
  }
  if (!state) notFound();
  return (
    <main id="glavni-sadrzaj">
      <SponsoredScreen accountId={userId} initial={state} />
    </main>
  );
}
