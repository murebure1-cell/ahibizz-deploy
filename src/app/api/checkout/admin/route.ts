import { adminHandlers } from "../../../../server/billing/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The administration's view of billing: asks for the administrator's account itself, so it is
// reachable while the app is closed. 404 while billing is off.
export const GET = adminHandlers.read;
