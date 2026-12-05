import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleInspection } from "../../../../server/moderation-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleInspection);
export const POST = administrationWhileClosed(handleInspection);
export const PUT = administrationWhileClosed(handleInspection);
export const DELETE = administrationWhileClosed(handleInspection);
