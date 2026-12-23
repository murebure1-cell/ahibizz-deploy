import { headers } from "next/headers";
import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { PreregistrationImport } from "../../../../components/admin/PreregistrationImport";
import { preregistrationsPath } from "../../../../lib/admin-navigation";
import { administrator } from "../../../../server/administrator";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { getPreregistrations, type NoticeStatus } from "../../../../server/preregistration/service";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Pretprijave");

/**
 * Pre-registrations, for the administration only: the import of a prepared file and the one
 * e-mail to the people it brought in.
 */
export default async function PreregistrationsPage() {
  await requireOpen();
  const profile = await administrator(preregistrationsPath);
  if (!profile) return <AdminUnavailable />;
  let notices: NoticeStatus | null = null;
  try {
    // Bound to the administrator the page is drawn for, as every action of the screen is.
    const bound = new Headers(await headers());
    bound.set("X-AhiBizz-Account-ID", profile.id);
    notices = (await getPreregistrations()?.notices(bound)) ?? null;
  } catch {
    // The screen still opens; it says the numbers are not available.
  }
  return <PreregistrationImport key={profile.id} operatorId={profile.id} notices={notices} />;
}
