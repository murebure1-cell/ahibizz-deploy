import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AppointmentDetail } from "../../../../../../components/booking/AppointmentDetail";
import { rowStyles, ScreenBar } from "../../../../../../components/ui/Rows";
import {
  appointmentPath,
  readAppointmentAddress,
} from "../../../../../../lib/customer-appointment";
import {
  AccountAccessError,
  type AccountNavigationProfile,
  accountTransaction,
  getAccountService,
} from "../../../../../../server/auth/accounts";
import { getAuthDatabasePool } from "../../../../../../server/auth/service";
import { readCustomerAppointment } from "../../../../../../server/customer-appointment";
import { getTranslator, titled } from "../../../../../../server/i18n";
import { requireOpen } from "../../../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Detalji termina", {
  robots: { index: false, follow: false },
});

/** One appointment, rental or stay of the signed-in person, opened from its card in "Termini". */
export default async function Page({ params }: { params: Promise<{ vrsta: string; id: string }> }) {
  await requireOpen();
  const { vrsta, id } = await params;
  const address = readAppointmentAddress(vrsta, id);
  if (!address) notFound();
  const t = await getTranslator();
  const path = appointmentPath(address.kind, address.id);
  const service = getAccountService();
  const pool = getAuthDatabasePool();
  let account: AccountNavigationProfile | undefined;
  try {
    if (service) account = await service.readNavigation(await headers());
  } catch (error) {
    if (error instanceof AccountAccessError && [401, 403].includes(error.status))
      redirect(`/prijava?nastavi=${encodeURIComponent(path)}`);
  }
  const appointment =
    account && pool
      ? await accountTransaction(pool, (client) =>
          readCustomerAppointment(client, account.profile.id, address.kind, address.id),
        ).catch(() => undefined)
      : undefined;
  // Somebody else's appointment and one that does not exist look the same: not found.
  if (appointment === null) notFound();
  return (
    <main id="glavni-sadrzaj" className={rowStyles.screen}>
      <ScreenBar
        title={appointment?.businessTitle ?? t("Detalji termina")}
        backHref="/nalog?odjeljak=termini"
        backLabel={t("Moji termini")}
      />
      {appointment && account ? (
        <AppointmentDetail
          appointment={appointment}
          accountId={account.profile.id}
          now={new Date().toISOString()}
        />
      ) : (
        <p className={rowStyles.lead} role="alert">
          {t("Termin trenutno nije dostupan. Pokušaj ponovo kasnije.")}
        </p>
      )}
    </main>
  );
}
