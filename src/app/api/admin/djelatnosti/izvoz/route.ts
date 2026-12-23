import { readBusinessView } from "../../../../../lib/admin-businesses";
import { businessesCsv } from "../../../../../server/admin/businesses";
import { adminDownload } from "../../../../../server/admin/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminDownload("djelatnosti.csv", (client, { url }) =>
  businessesCsv(client, readBusinessView(url.searchParams)),
);
