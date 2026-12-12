import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { CreditsPaid } from "../../../../../components/billing/CreditsScreen";
import { ProbaReturnNote } from "../../../../../components/billing/ProbaCheckout";
import { ReturnStatus } from "../../../../../components/billing/ReturnStatus";
import { AccountAccessError } from "../../../../../server/auth/accounts";
import { getAuthService } from "../../../../../server/auth/service";
import {
  type CreditOrderState,
  storedCreditOrderState,
  verifyCreditOrder,
} from "../../../../../server/billing/credits";
import { billingService } from "../../../../../server/billing/http";
import { titled } from "../../../../../server/i18n";
import { requireOpen } from "../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Ahi krediti", { robots: { index: false, follow: false } });
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * Where the credits screen sends the member once the frame is done: the credits are added, or
 * the wait for a payment that is not settled yet. The order's id is the only thing read from the
 * address; the outcome is read from Dodo by the server, never from the address or the frame.
 */
export default async function CreditsReturnPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOpen();
  const service = billingService();
  if (service === "off" || !service || !service.config.creditProducts) notFound();
  const { narudzba } = await searchParams;
  if (typeof narudzba !== "string" || !uuidPattern.test(narudzba)) notFound();
  const orderId = narudzba.toLowerCase();
  const auth = getAuthService();
  const session = auth ? await auth.api.getSession({ headers: await headers() }) : null;
  if (!session?.user?.id)
    redirect(
      `/prijava?nastavi=${encodeURIComponent(`/naplata/krediti/povratak?narudzba=${orderId}`)}`,
    );
  const userId = session.user.id;
  let state: CreditOrderState | null = null;
  let missing = false;
  try {
    state = await verifyCreditOrder(service, orderId, userId);
  } catch (error) {
    missing = error instanceof AccountAccessError && error.status === 404;
  }
  if (missing) notFound();
  // Dodo could not be asked just now: what is stored is shown and the screen keeps asking.
  if (!state) state = await storedCreditOrderState(service.pool, orderId, userId).catch(() => null);
  if (!state) notFound();
  // A failed order is tried again from the packs; a refunded one is in the history there.
  if (state.state === "failed" || state.state === "refunded") redirect("/naplata/krediti");
  return (
    <main id="glavni-sadrzaj">
      {state.state === "paid" ? (
        <>
          <CreditsPaid credits={state.credits} />
          {/* The trial app's simulator took no money and sent no invoice; the page says so. */}
          {service.config.simulated && <ProbaReturnNote />}
        </>
      ) : (
        <ReturnStatus accountId={userId} orderId={orderId} held={state.state === "held"} />
      )}
    </main>
  );
}
