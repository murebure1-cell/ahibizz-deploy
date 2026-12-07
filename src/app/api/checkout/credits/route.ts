import { closedForBilling, creditHandlers } from "../../../../server/billing/http";
import { administrationWhileClosed } from "../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// "Ahi krediti": the member's balance and history, and a new order of a pack. 404 while billing
// is off or the credit products are not set; closed to all but the administration while the app
// is closed.
export const GET = administrationWhileClosed(creditHandlers.state, { closed: closedForBilling });
export const POST = administrationWhileClosed(creditHandlers.order, { closed: closedForBilling });
