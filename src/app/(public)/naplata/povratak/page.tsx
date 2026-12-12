import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { PaidResult } from "../../../../components/billing/PaidResult";
import { ProbaReturnNote } from "../../../../components/billing/ProbaCheckout";
import { ReturnStatus } from "../../../../components/billing/ReturnStatus";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getAuthService } from "../../../../server/auth/service";
import { billingService } from "../../../../server/billing/http";
import {
  type OrderState,
  paidOrderAmount,
  storedOrderState,
  verifyOrder,
} from "../../../../server/billing/orders";
import { getTranslator, titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Moja članarina", {
  robots: { index: false, follow: false },
});
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * Where the payment page sends the member once the frame is done: "Plaćeno", or the wait for a
 * payment that is not settled yet. The order's id is the only thing read from the address; the
 * outcome is read from Dodo by the server, never from the address or the frame.
 */
export default async function PaymentReturnPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const service = billingService();
  if (service === "off" || !service) notFound();
  const { narudzba } = await searchParams;
  if (typeof narudzba !== "string" || !uuidPattern.test(narudzba)) notFound();
  const orderId = narudzba.toLowerCase();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id)
    redirect(`/prijava?nastavi=${encodeURIComponent(`/naplata/povratak?narudzba=${orderId}`)}`);
  const userId = session.user.id;
  let state: OrderState | null = null;
  let missing = false;
  try {
    state = await verifyOrder(service, orderId, userId);
  } catch (error) {
    missing = error instanceof AccountAccessError && error.status === 404;
  }
  if (missing) notFound();
  // Dodo could not be asked just now: what is stored is shown and the screen keeps asking.
  if (!state) state = await storedOrderState(service.pool, orderId, userId).catch(() => null);
  if (!state) notFound();
  if (state.state === "failed") redirect(`/naplata/placanje?paket=${state.package}`);
  if (state.state !== "paid")
    return (
      <main id="glavni-sadrzaj">
        <ReturnStatus
          accountId={userId}
          orderId={orderId}
          package={state.package}
          held={state.state === "held"}
        />
      </main>
    );
  const paid = await paidOrderAmount(service.pool, orderId, userId).catch(() => null);
  return (
    <main id="glavni-sadrzaj">
      <PaidResult package={state.package} paidEurCents={paid} t={await getTranslator()} />
      {/* The trial app's simulator took no money and sent no invoice; the page says so. */}
      {service.config.simulated && <ProbaReturnNote />}
    </main>
  );
}
