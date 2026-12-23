import { headers } from "next/headers";
import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { OpeningMail } from "../../../../components/admin/OpeningMail";
import { openingMailPath, systemBack } from "../../../../lib/admin-navigation";
import type { OpeningMailStatus } from "../../../../lib/opening-mail";
import { administrator } from "../../../../server/administrator";
import { titled } from "../../../../server/i18n";
import { requireOpen } from "../../../../server/opening-gate";
import { getOpeningMail } from "../../../../server/opening-mail/service";

export const dynamic = "force-dynamic";
export const generateMetadata = titled("Email o otvaranju");

/**
 * "AhiBizz je otvoren", for the administration only: who would get which form of the message,
 * and the one action that sends it once the app is open.
 */
export default async function OpeningMailPage() {
  await requireOpen();
  const profile = await administrator(openingMailPath);
  if (!profile) return <AdminUnavailable title="Email o otvaranju" back={systemBack} />;
  let status: OpeningMailStatus | null = null;
  try {
    // Bound to the administrator the page is drawn for, as the action of the screen is.
    const bound = new Headers(await headers());
    bound.set("X-AhiBizz-Account-ID", profile.id);
    status = (await getOpeningMail()?.status(bound)) ?? null;
  } catch {
    // The screen still opens; it says the numbers are not available.
  }
  return <OpeningMail key={profile.id} operatorId={profile.id} status={status} />;
}
