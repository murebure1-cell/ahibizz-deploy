import { handleModerationAdmin } from "../../../../../server/moderation-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handleModerationAdmin;
export const POST = handleModerationAdmin;
export const PUT = handleModerationAdmin;
export const DELETE = handleModerationAdmin;
