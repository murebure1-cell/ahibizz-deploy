import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { SponsoredScreen } from "../../../../components/billing/SponsoredScreen";
import { readSponsoredChoice, sponsoredPath } from "../../../../lib/sponsored";
import { getAuthService } from "../../../../server/auth/service";
import { billingService } from "../../../../server/billing/http";
import { creditsExempt, readPurchaseFacts } from "../../../../server/billing/orders";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { readSponsoredState, type SponsoredState } from "../../../../server/promotions/sponsored";
import { cameFromPlace } from "../../../../server/screen-back";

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
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const service = billingService();
  if (service === "off" || !service || !service.config.creditProducts) notFound();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(sponsoredPath)}`);
  const userId = session.user.id;
  const query = await searchParams;
  const asked = query.djelatnost;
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
  // Back to where it was opened from: "Ahi krediti", "Moja članarina" or the profile.
  const [from, t] = await Promise.all([cameFromPlace(["/naplata", "/nalog"]), getTranslator()]);
  const path = from?.split("?")[0];
  const back =
    path === "/naplata/krediti"
      ? { href: path, label: t("Ahi krediti") }
      : path === "/naplata"
        ? { href: path, label: t("Moja članarina") }
        : { href: from && path?.startsWith("/nalog") ? from : "/nalog", label: t("Moj profil") };
  return (
    <main id="glavni-sadrzaj">
      <SponsoredScreen
        accountId={userId}
        initial={state}
        start={readSponsoredChoice(query)}
        back={back}
      />
    </main>
  );
}
