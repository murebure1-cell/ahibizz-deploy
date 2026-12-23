import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AdminUnavailable } from "../../../../../components/admin/AdminScreen";
import { MemberCard } from "../../../../../components/admin/MemberCard";
import { memberCardPath, membersBack } from "../../../../../lib/admin-navigation";
import { readMemberCard } from "../../../../../server/admin/member-card";
import { administrator } from "../../../../../server/administrator";
import { getAccountService } from "../../../../../server/auth/accounts";
import { requireOpen } from "../../../../../server/opening-gate";
import { logUnavailable } from "../../../../../server/system-log";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kartica člana" };

export default async function MemberCardPage({ params }: { params: Promise<{ id: string }> }) {
  await requireOpen();
  const { id } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) notFound();
  const profile = await administrator(memberCardPath(id));
  const service = getAccountService();
  if (!profile || !service) return <AdminUnavailable title="Kartica člana" back={membersBack} />;
  const member = await service
    .adminRead(await headers(), (client) => readMemberCard(client, id), false)
    .catch((error) => {
      logUnavailable("Member card", error);
      return undefined;
    });
  if (member === undefined) return <AdminUnavailable title="Kartica člana" back={membersBack} />;
  if (!member) notFound();
  return <MemberCard key={member.id} accountId={profile.id} member={member} />;
}
