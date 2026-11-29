import { handleMessagePolicyRequest } from "../../../../../server/message-policy";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handleMessagePolicyRequest;
export const PATCH = handleMessagePolicyRequest;
export const POST = handleMessagePolicyRequest;
