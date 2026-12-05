import {
  closedForBilling,
  handleMembershipRequest,
  memberHandlers,
} from "../../../../server/billing/http";
import { administrationWhileClosed } from "../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The member's membership state, and a new order. 404 while billing is off; closed to all but
// the administration while the app is closed.
export const GET = administrationWhileClosed(memberHandlers.state, {
  closed: closedForBilling,
});
export const POST = administrationWhileClosed(handleMembershipRequest, {
  closed: closedForBilling,
});
