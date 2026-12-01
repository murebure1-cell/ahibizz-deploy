import { handleAdminMessageRequest } from "../../../../server/admin-message";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = handleAdminMessageRequest;
