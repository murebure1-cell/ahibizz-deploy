import { administrationWhileClosed } from "../../../server/closed-api";
import { readLiveTotals } from "../../../server/live-totals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/uzivo → the numbers of "AhiBizz uživo" (LiveTotals), for the web and the Play app. */
async function totals() {
  const found = await readLiveTotals();
  return Response.json(found ?? { error: "UNAVAILABLE" }, {
    status: found ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}

export const GET = administrationWhileClosed(totals);
