import { closedForBilling, creditHandlers } from "../../../../../../server/billing/http";
import { administrationWhileClosed } from "../../../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The member's own order of Ahi credits, verified with Dodo. 404 while billing is off or the
// credit products are not set; closed to all but the administration while the app is closed.
export const GET = administrationWhileClosed(creditHandlers.orderState, {
  closed: closedForBilling,
});
