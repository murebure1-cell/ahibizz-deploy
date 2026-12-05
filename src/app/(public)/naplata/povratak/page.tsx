import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import styles from "../../../../components/billing/billing.module.css";
import { ReturnStatus } from "../../../../components/billing/ReturnStatus";
import { Icon } from "../../../../components/Icon";
import { billingPrice } from "../../../../lib/billing-theme";
import { packageMonthlyPrice, packageName } from "../../../../lib/packages";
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
export const generateMetadata = titled("Moj paket", { robots: { index: false, follow: false } });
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
  const t = await getTranslator();
  const name = packageName(state.package);
  const paid = await paidOrderAmount(service.pool, orderId, userId).catch(() => null);
  return (
    <main id="glavni-sadrzaj">
      <div className={styles.result}>
        <span className={styles.mark} aria-hidden="true">
          <Icon name="check" />
        </span>
        <h1 className={styles.title}>{t("Paket {name} je aktivan", { name })}</h1>
        <p className={styles.resultText}>
          {paid
            ? t("Plaćeno {price}. Račun je poslan na email. Paket se već vidi u aplikaciji.", {
                price: billingPrice(packageMonthlyPrice(state.package), paid),
              })
            : t("Račun je poslan na email. Paket se već vidi u aplikaciji.")}
        </p>
        <div className={styles.actions}>
          <Link className="button button-primary" href="/">
            {t("Otvori AhiBizz")}
          </Link>
          <Link className={`button ${styles.outline}`} href="/naplata">
            {t("Moj paket")}
          </Link>
        </div>
      </div>
    </main>
  );
}
