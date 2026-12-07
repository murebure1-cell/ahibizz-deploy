import { closedForBilling } from "../../../../server/billing/http";
import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleSwitchOn } from "../../../../server/promotions/sponsored-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// "Sponzorisano": the owner switches a place on and pays it with Ahi credits. 404 while billing
// is off or the credit products are not set; closed to all but the administration while the app
// is closed.
export const POST = administrationWhileClosed(handleSwitchOn, { closed: closedForBilling });
