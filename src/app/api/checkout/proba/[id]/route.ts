import { closedForBilling } from "../../../../../server/billing/http";
import { probaCheckoutHandlers } from "../../../../../server/billing/proba-checkout";
import { administrationWhileClosed } from "../../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The trial app's checkout (docs/handover/PROBA.md, part 7): what its panel shows of one session,
// and its two outcomes, "Plati (proba)" and "Kartica odbijena (proba)". Nothing is charged. 404
// everywhere but on the trial app without Dodo settings of its own; closed to all but the
// administration while the app is closed.
export const GET = administrationWhileClosed(probaCheckoutHandlers.view, {
  closed: closedForBilling,
});
export const POST = administrationWhileClosed(probaCheckoutHandlers.act, {
  closed: closedForBilling,
});
