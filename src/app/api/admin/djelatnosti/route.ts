import { readBusinessView } from "../../../../lib/admin-businesses";
import { readBusinesses } from "../../../../server/admin/businesses";
import { adminRead } from "../../../../server/admin/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("businesses", (client, { url }) =>
  readBusinesses(client, readBusinessView(url.searchParams)),
);
