import { closedForBilling, handleOrderStateRequest } from "../../../../../../server/billing/http";
import { administrationWhileClosed } from "../../../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The member's own order, verified with Dodo. 404 while billing is off; closed to all but the
// administration while the app is closed.
export const GET = administrationWhileClosed(handleOrderStateRequest, { closed: closedForBilling });
