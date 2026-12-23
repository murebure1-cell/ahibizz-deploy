import { readMemberView } from "../../../../../lib/admin-members";
import { adminDownload } from "../../../../../server/admin/http";
import { membersCsv } from "../../../../../server/admin/members";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminDownload("clanovi.csv", (client, { url }) =>
  membersCsv(client, readMemberView(url.searchParams)),
);
