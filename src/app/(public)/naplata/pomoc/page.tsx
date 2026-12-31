import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AidScreen } from "../../../../components/billing/AidScreen";
import { dateKey } from "../../../../lib/booking-time";
import { IS_PLAY_EDITION } from "../../../../lib/distribution";
import { readMemberAids } from "../../../../server/admin/aid";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { readCredits } from "../../../../server/billing/credits";
import { billingService } from "../../../../server/billing/http";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Pomoć udruženja", {
  robots: { index: false, follow: false },
});

/**
 * "Pomoć udruženja": what the association gave this member and how it comes back. Absent for
 * everybody who has none, and in the Play edition (Google's rules for loans).
 */
export default async function AidPage() {
  await requireOpen();
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (IS_PLAY_EDITION || !auth || !pool) notFound();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent("/naplata/pomoc")}`);
  const userId = session.user.id;
  const aids = await readMemberAids(pool, userId);
  if (aids.length === 0) notFound();
  const service = billingService();
  const credits =
    service && service !== "off" && service.config.creditProducts
      ? await readCredits(service.pool, service.config, userId)
          .then((read) => read.balance)
          .catch(() => undefined)
      : undefined;
  return (
    <main id="glavni-sadrzaj">
      <AidScreen aids={aids} today={dateKey(new Date(), "Europe/Sarajevo")} credits={credits} />
    </main>
  );
}
