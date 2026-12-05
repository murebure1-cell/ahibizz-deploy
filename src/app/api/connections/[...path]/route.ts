import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleConnectionsRequest } from "../../../../server/connections-http";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleConnectionsRequest);
export const PATCH = administrationWhileClosed(handleConnectionsRequest);
export const POST = administrationWhileClosed(handleConnectionsRequest);
