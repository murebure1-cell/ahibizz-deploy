import { closedForBilling, memberHandlers } from "../../../../../server/billing/http";
import { administrationWhileClosed } from "../../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// "Moja članarina". 404 while billing is off; closed to all but the administration while the app
// is closed.
export const POST = administrationWhileClosed(memberHandlers.change, {
  closed: closedForBilling,
});
export const DELETE = administrationWhileClosed(memberHandlers.cancelChange, {
  closed: closedForBilling,
});
