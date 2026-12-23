import { readMemberView } from "../../../../lib/admin-members";
import { adminRead } from "../../../../server/admin/http";
import { readMembers } from "../../../../server/admin/members";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("members", (client, { url }) =>
  readMembers(client, readMemberView(url.searchParams)),
);
