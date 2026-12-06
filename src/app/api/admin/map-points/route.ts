import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleMapPointsRequest } from "../../../../server/map-points-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleMapPointsRequest);
export const POST = administrationWhileClosed(handleMapPointsRequest);
