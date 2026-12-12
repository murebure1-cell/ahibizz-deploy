import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { AdminScreen, ErrorBox } from "../../../../../../components/admin/AdminKit";
import { ReportedConversation } from "../../../../../../components/admin/ReportedConversation";
import { AccountAccessError } from "../../../../../../server/auth/accounts";
import { getTranslator } from "../../../../../../server/i18n";
import { requireOpen } from "../../../../../../server/opening-gate";
import {
  getReportedConversations,
  type ReportedConversation as Reported,
} from "../../../../../../server/reported-conversation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Prijavljeni razgovor", robots: { index: false, follow: false } };
const queue = "/administracija/zahtjevi";

/**
 * A reported conversation, for the administration to read (the owner's decision of 2026-12-12).
 * The address carries the report, and the server finds the conversation from it: without an open
 * report from one of the two people there is no page. Each opening is recorded.
 */
export default async function ReportedConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ prije?: string }>;
}) {
  await requireOpen();
  const [{ id }, query, t] = await Promise.all([params, searchParams, getTranslator()]);
  const before = /^[1-9]\d{0,9}$/.test(query.prije ?? "") ? Number(query.prije) : undefined;
  const service = getReportedConversations();
  let conversation: Reported | undefined;
  if (service)
    try {
      conversation = await service.read(await headers(), id, before);
    } catch (error) {
      if (!(error instanceof AccountAccessError)) throw error;
      if (error.status === 401) redirect(`/prijava?nastavi=${encodeURIComponent(queue)}`);
      if (error.status === 403) redirect("/nalog");
      if (error.status === 404 || error.status === 400) notFound();
    }
  return (
    <AdminScreen
      detail
      title={t("Prijavljeni razgovor")}
      description={t("Samo za čitanje. Otvoren iz prijave.")}
      backHref={queue}
      backLabel={t("Zahtjevi i prijave")}
    >
      {conversation ? (
        <ReportedConversation conversation={conversation} />
      ) : (
        <ErrorBox text={t("Razgovor trenutno nije dostupan.")} />
      )}
    </AdminScreen>
  );
}
