import { administrationWhileClosed } from "../../../server/closed-api";
import { handleDotRequest } from "../../../server/dot/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = administrationWhileClosed(handleDotRequest);
export const GET = administrationWhileClosed(handleDotRequest);
