import { readMembershipView } from "../../../../lib/admin-overview";
import { adminDownload, adminRead } from "../../../../server/admin/http";
import { membershipsCsv, readAdminMembershipRows } from "../../../../server/admin-memberships";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const list = adminRead("memberships", (client, { url }) =>
  readAdminMembershipRows(client, readMembershipView(url.searchParams)),
);
const file = adminDownload("clanarine.csv", async (client, { url }) =>
  membershipsCsv(await readAdminMembershipRows(client, readMembershipView(url.searchParams), null)),
);
// The file keeps its older address, "?izvoz=csv" of the same list.
export const GET: typeof list = (request, context) =>
  (new URL(request.url).searchParams.get("izvoz") === "csv" ? file : list)(request, context);
