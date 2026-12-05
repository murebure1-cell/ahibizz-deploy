import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleContentReport } from "../../../../server/support-request-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = administrationWhileClosed(handleContentReport);
