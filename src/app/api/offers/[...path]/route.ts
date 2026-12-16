import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleOffersRequest } from "../../../../server/offers-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// While the app is closed only the administration reaches this (server/closed-api.ts).
export const GET = administrationWhileClosed(handleOffersRequest);
export const POST = administrationWhileClosed(handleOffersRequest);
