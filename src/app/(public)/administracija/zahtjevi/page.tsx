import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminScreen, ErrorBox, Note } from "../../../../components/admin/AdminKit";
import kit from "../../../../components/admin/kit.module.css";
import { SupportRequests } from "../../../../components/admin/SupportRequests";
import { msg } from "../../../../lib/i18n/translate";
import { getAccountErasure } from "../../../../server/account-erasure";
import { AccountAccessError } from "../../../../server/auth/accounts";
import { getTranslator } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { getReportedConversations } from "../../../../server/reported-conversation";
import { getSupportRequests, type OpenSupportRequest } from "../../../../server/support-requests";
import { resolveSupportRequest } from "../../../../server/support-resolution";

export const dynamic = "force-dynamic";
export const metadata = { title: "Zahtjevi i prijave" };
const route = "/administracija/zahtjevi";
const erasureStatuses: Record<string, string> = {
  potvrda: msg("Email za potvrdu mora odgovarati nalogu iz zahtjeva."),
  zasticen: msg("Brisanje administratorskog naloga treba obraditi kroz podršku."),
  termini: msg("Nalog ima buduće aktivne termine. Prvo dogovori njihovu obradu s učesnicima."),
  djelatnosti: msg("Prvo prenesi ili ukloni djelatnosti koje su još vezane za ovaj nalog."),
  zahtjev: msg("Zahtjev više nije otvoren. Provjeri red zahtjeva."),
  naplata: msg("Nalog ima uključenu naplatu. Prvo otkaži pretplatu u Dodo panelu."),
};
const erasureErrorStatus: Record<string, string> = {
  INVALID_ERASURE_CONFIRMATION: "potvrda",
  ERASURE_PROTECTED_ACCOUNT: "zasticen",
  ERASURE_BOOKING_PENDING: "termini",
  ERASURE_BUSINESS_PENDING: "djelatnosti",
  ERASURE_REQUEST_CHANGED: "zahtjev",
  SUBSCRIPTION_ACTIVE: "naplata",
};

async function closeReport(form: FormData) {
  "use server";
  try {
    await resolveSupportRequest(
      getSupportRequests(),
      await headers(),
      form.get("operator"),
      form.get("id"),
    );
  } catch {
    redirect(`${route}?status=provjeri`);
  }
  revalidatePath(route);
  redirect(route);
}

async function deleteReport(form: FormData) {
  "use server";
  const reports = getReportedConversations();
  const operatorId = form.get("operator");
  if (
    !reports ||
    typeof operatorId !== "string" ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(operatorId) ||
    form.get("confirm") !== "on"
  )
    redirect(`${route}?status=provjeri`);
  // Bound to the administrator who saw the card, as closing a request is.
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("X-AhiBizz-Account-ID", operatorId);
  try {
    await reports.remove(requestHeaders, form.get("id"));
  } catch {
    redirect(`${route}?status=provjeri`);
  }
  revalidatePath(route);
  redirect(`${route}?status=prijava-obrisana`);
}

async function eraseAccount(form: FormData) {
  "use server";
  const erase = getAccountErasure();
  const operatorId = form.get("operator");
  if (!erase || typeof operatorId !== "string" || !operatorId) redirect(`${route}?status=provjeri`);
  const requestHeaders = new Headers(await headers());
  requestHeaders.set("X-AhiBizz-Account-ID", operatorId);
  try {
    await erase(requestHeaders, form.get("request"), form.get("confirmation"));
  } catch (error) {
    const status = error instanceof AccountAccessError ? erasureErrorStatus[error.code] : undefined;
    redirect(`${route}?status=${status ?? "provjeri"}`);
  }
  revalidatePath(route);
  redirect(`${route}?status=obrisan`);
}

export default async function SupportQueue({
  searchParams,
}: {
  searchParams: Promise<{ strana?: string; status?: string }>;
}) {
  await requireOpen();
  const [params, t] = await Promise.all([searchParams, getTranslator()]);
  const index = /^\d{1,5}$/.test(params.strana ?? "") ? Math.max(0, Number(params.strana) - 1) : 0;
  const service = getSupportRequests();
  let data: { requests: OpenSupportRequest[]; more: boolean; operatorId: string } | undefined;
  try {
    data = await service?.pending(await headers(), index);
  } catch (error) {
    if (error instanceof AccountAccessError && error.status === 401)
      redirect("/prijava?nastavi=%2Fadministracija%2Fzahtjevi");
    if (error instanceof AccountAccessError && error.status === 403) redirect("/nalog");
  }
  const erasureStatus =
    params.status &&
    Object.hasOwn(erasureStatuses, params.status) &&
    erasureStatuses[params.status];
  return (
    <AdminScreen title={t("Zahtjevi i prijave")}>
      {params.status === "provjeri" && (
        <Note tone="error" icon="warning" role="alert">
          {t("Provjeri status prijave prije ponovnog pokušaja.")}
        </Note>
      )}
      {erasureStatus && (
        <Note tone="error" icon="warning" role="alert">
          {t(erasureStatus)}
        </Note>
      )}
      {params.status === "obrisan" && data && (
        <Note tone="ok" icon="check" role="status">
          {t("Zahtjev za brisanje je obrađen.")}
        </Note>
      )}
      {params.status === "prijava-obrisana" && data && (
        <Note tone="ok" icon="check" role="status">
          {t("Prijava razgovora je obrisana. Razgovor se više ne može otvoriti.")}
        </Note>
      )}
      {!data ? (
        <ErrorBox text={t("Zahtjevi trenutno nisu dostupni.")} />
      ) : (
        <>
          <SupportRequests
            key={index}
            requests={data.requests}
            operatorId={data.operatorId}
            closeAction={closeReport}
            eraseAction={eraseAccount}
            deleteReportAction={deleteReport}
          />
          {(index > 0 || data.more) && (
            <nav className={kit.pager} aria-label={t("Stranice zahtjeva")}>
              {index > 0 && (
                <Link className="button button-small" href={`${route}?strana=${index}`}>
                  {t("Prethodna")}
                </Link>
              )}
              {data.more && (
                <Link className="button button-small" href={`${route}?strana=${index + 2}`}>
                  {t("Sljedeća")}
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </AdminScreen>
  );
}
