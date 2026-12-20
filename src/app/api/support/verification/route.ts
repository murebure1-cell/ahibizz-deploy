import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleVerificationRequest } from "../../../../server/support-request-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleVerificationRequest);
export const POST = administrationWhileClosed(handleVerificationRequest);
