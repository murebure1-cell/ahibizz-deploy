import { administrationWhileClosed } from "../../../../server/closed-api";
import { creditReads, handleAppSwitchOn } from "../../../../server/promotions/sponsored-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// "Sponzorisano" for the app, in both editions: prices in credits, the owner's places, and
// switching a place on with credits already held. 404 wherever credits are off.
export const GET = administrationWhileClosed(creditReads.sponsored);
export const POST = administrationWhileClosed(handleAppSwitchOn);
