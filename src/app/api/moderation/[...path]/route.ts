import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleModerationPublic } from "../../../../server/moderation-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleModerationPublic);
export const POST = administrationWhileClosed(handleModerationPublic);
