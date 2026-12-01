import { handleModerationPublic } from "../../../../server/moderation-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handleModerationPublic;
export const POST = handleModerationPublic;
