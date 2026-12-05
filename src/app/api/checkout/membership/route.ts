import { closedForBilling, handleMembershipRequest } from "../../../../server/billing/http";
import { administrationWhileClosed } from "../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A member orders a package. 404 while billing is off; closed to all but the administration
// while the app is closed.
export const POST = administrationWhileClosed(handleMembershipRequest, {
  closed: closedForBilling,
});
