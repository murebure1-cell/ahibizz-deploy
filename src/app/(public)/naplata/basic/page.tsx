import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { BasicIncluded } from "../../../../components/billing/BasicIncluded";
import { getAuthService } from "../../../../server/auth/service";
import { billingConfiguration } from "../../../../server/billing/config";
import { startFreeTerm } from "../../../../server/billing/free-term";
import { billingService } from "../../../../server/billing/http";
import { type MembershipState, readMembershipStanding } from "../../../../server/billing/standing";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Moj paket", { robots: { index: false, follow: false } });

/**
 * "Basic je uključen": Basic's free first year, for a member whose year is running. Anyone else
 * is sent to "Moj paket". No card is asked for and nothing is charged here.
 */
export default async function BasicPage() {
  if (!billingConfiguration()) notFound();
  await requireOpen();
  const service = billingService();
  if (service === "off" || !service) notFound();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent("/naplata/basic")}`);
  // A member who was already signed in when billing was switched on gets the free year here.
  await startFreeTerm(service.pool, session.user.id).catch(() => {});
  let state: MembershipState | null = null;
  try {
    state = await readMembershipStanding(service.pool, session.user.id, service.config);
  } catch {
    state = null;
  }
  if (!state) notFound();
  if (state.standing !== "free" || !state.freeUntil) redirect("/naplata");
  return (
    <main id="glavni-sadrzaj">
      <BasicIncluded freeUntil={state.freeUntil} t={await getTranslator()} />
    </main>
  );
}
