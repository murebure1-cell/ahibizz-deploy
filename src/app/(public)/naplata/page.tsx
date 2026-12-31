import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { MembershipScreen } from "../../../components/billing/MembershipScreen";
import { MembershipYear } from "../../../components/billing/MembershipYear";
import { hasAid } from "../../../server/admin/aid";
import { getAuthService } from "../../../server/auth/service";
import { readCredits } from "../../../server/billing/credits";
import { startFreeTerm } from "../../../server/billing/free-term";
import { billingService } from "../../../server/billing/http";
import { listCreditPurchases, listInvoices } from "../../../server/billing/invoices";
import { type MembershipState, readMembershipStanding } from "../../../server/billing/standing";
import { titled } from "../../../server/i18n";
import { readMembershipRecord } from "../../../server/membership-record";
import { requireOpen } from "../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Moja članarina", {
  robots: { index: false, follow: false },
});

/**
 * "Moja članarina": the package the account holds, how it stands, and what can be done with it.
 * Absent while billing is off and in the Play edition, and for accounts that are never charged.
 * `?odjeljak=racuni` opens the invoices alone on a computer; the phone has them on the same screen.
 */
export default async function MembershipPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const service = billingService();
  if (service === "off" || !service) notFound();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent("/naplata")}`);
  const userId = session.user.id;
  // A member who was already signed in when billing was switched on gets the free year here.
  await startFreeTerm(service.pool, userId).catch(() => {});
  let state: MembershipState | null = null;
  try {
    state = await readMembershipStanding(service.pool, userId, service.config);
  } catch {
    state = null;
  }
  if (!state || state.standing === "exempt") notFound();
  const [invoices, purchases] = await Promise.all([
    listInvoices(service.pool, userId, service.config).catch(() => null),
    listCreditPurchases(service.pool, userId, service.config).catch(() => null),
  ]);
  // The row to "Ahi krediti", only while credits are offered; a balance that cannot be read now
  // leaves the row out.
  const credits = service.config.creditProducts
    ? await readCredits(service.pool, service.config, userId)
        .then((read) => read.balance)
        .catch(() => undefined)
    : undefined;
  const [record, aid] = await Promise.all([
    readMembershipRecord(service.pool, userId).catch(() => null),
    hasAid(service.pool, userId).catch(() => false),
  ]);
  return (
    <main id="glavni-sadrzaj">
      <MembershipScreen
        accountId={userId}
        initial={state}
        part={(await searchParams).odjeljak === "racuni" ? "invoices" : undefined}
        invoices={invoices}
        purchases={purchases}
        credits={credits}
        aid={aid}
        year={
          record && (
            <MembershipYear
              record={record}
              name={session.user.name}
              sinceYear={new Date(session.user.createdAt).getFullYear()}
            />
          )
        }
      />
    </main>
  );
}
