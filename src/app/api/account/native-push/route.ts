import { handleNativePushRequest } from "../../../../server/push/native";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handleNativePushRequest;
export const POST = handleNativePushRequest;
