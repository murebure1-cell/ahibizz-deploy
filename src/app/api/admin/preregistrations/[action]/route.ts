import { handlePreregistrationRequest } from "../../../../../server/preregistration-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = handlePreregistrationRequest;
export const POST = handlePreregistrationRequest;
