import { AdminUnavailable } from "../../../../components/admin/AdminScreen";
import { Mailbox } from "../../../../components/admin/Mailbox";
import { mailboxPath } from "../../../../lib/mailbox";
import { administrator } from "../../../../server/administrator";
import { requireOpen } from "../../../../server/opening-gate";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pošta", robots: { index: false, follow: false } };

export default async function MailboxPage() {
  await requireOpen();
  const profile = await administrator(mailboxPath);
  if (!profile) return <AdminUnavailable title="Pošta" />;
  return <Mailbox accountId={profile.id} />;
}
