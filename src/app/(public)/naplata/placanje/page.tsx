import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { PaymentScreen } from "../../../../components/billing/PaymentScreen";
import { accountDateInSentence } from "../../../../lib/display-date";
import { isPackageId, type PackageId } from "../../../../lib/packages";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { billingConfiguration } from "../../../../server/billing/config";
import {
  orderDecision,
  type PurchaseFacts,
  purchaseExempt,
  readPurchaseFacts,
} from "../../../../server/billing/orders";
import { readMemberSubscription } from "../../../../server/billing/standing";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Moj paket", { robots: { index: false, follow: false } });

/**
 * "Plaćanje": a member pays a package inside this page, in Dodo's frame; with `kartica=1`, a
 * member whose charge failed enters a new card there. Absent while billing is off and in the
 * Play edition. The page only decides who may see it; the order is created by the screen through
 * the interface, and what was paid is decided by the server alone.
 */
export default async function PaymentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!billingConfiguration()) notFound();
  await requireOpen();
  const config = billingConfiguration();
  if (!config) notFound();
  const { paket, kartica } = await searchParams;
  const cardUpdate = kartica === "1";
  if (!cardUpdate && !isPackageId(paket)) notFound();
  const address = cardUpdate ? "/naplata/placanje?kartica=1" : `/naplata/placanje?paket=${paket}`;
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id) redirect(`/prijava?nastavi=${encodeURIComponent(address)}`);
  const pool = getAuthDatabasePool();
  let facts: PurchaseFacts | null = null;
  let charged: PackageId | "none" | null = null;
  try {
    facts = pool ? await readPurchaseFacts(pool, session.user.id, config) : null;
    if (pool && cardUpdate) {
      const subscription = await readMemberSubscription(pool, session.user.id, config);
      charged =
        subscription && (subscription.status === "on_hold" || subscription.status === "past_due")
          ? subscription.package
          : "none";
    }
  } catch {
    facts = null;
  }
  if (!facts || purchaseExempt(facts)) notFound();
  const now = new Date();
  const nextMonth = new Date(now);
  nextMonth.setMonth(nextMonth.getMonth() + 1);
  if (cardUpdate) {
    // Only a membership whose charge failed has a card to replace.
    if (!charged || charged === "none") redirect("/naplata");
    return (
      <main id="glavni-sadrzaj">
        <PaymentScreen
          accountId={session.user.id}
          name={facts.name}
          email={facts.email}
          package={charged}
          held={facts.held}
          basicOffered={false}
          trial={false}
          nextPayment={accountDateInSentence(nextMonth)}
          cardUpdate
        />
      </main>
    );
  }
  if (!isPackageId(paket)) notFound();
  if (facts.subscribed) redirect("/naplata");
  const basic = orderDecision(facts, "basic", now);
  const basicOffered = "trialDays" in basic;
  if (paket === "basic" && !basicOffered) redirect("/naplata/basic");
  const trial = paket === "basic" && "trialDays" in basic && basic.trialDays > 0;
  return (
    <main id="glavni-sadrzaj">
      <PaymentScreen
        key={paket}
        accountId={session.user.id}
        name={facts.name}
        email={facts.email}
        package={paket}
        held={facts.held}
        basicOffered={basicOffered}
        trial={trial}
        nextPayment={accountDateInSentence(trial && facts.freeUntil ? facts.freeUntil : nextMonth)}
      />
    </main>
  );
}
