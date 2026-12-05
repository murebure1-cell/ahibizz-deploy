import { handleBusinessOwnershipRequest } from "../../../../../server/business-ownership-http";
import { administrationWhileClosed } from "../../../../../server/closed-api";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleBusinessOwnershipRequest);
export const POST = administrationWhileClosed(handleBusinessOwnershipRequest);
export const PUT = administrationWhileClosed(handleBusinessOwnershipRequest);
