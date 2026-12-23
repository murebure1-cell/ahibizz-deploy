import { readLogView } from "../../../../lib/admin-log";
import { adminRead } from "../../../../server/admin/http";
import { readLog } from "../../../../server/admin/log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("log", (client, { url }) =>
  readLog(client, readLogView(url.searchParams)),
);
