import { administrationWhileClosed } from "../../../server/closed-api";
import { creditReads } from "../../../server/promotions/sponsored-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// "Ahi krediti" for the app, in both editions: the balance and its history, no pack and no
// checkout (buying stays on the web, /api/checkout/credits). 404 wherever credits are off.
export const GET = administrationWhileClosed(creditReads.credits);
