import { adminHandlers } from "../../../../../server/billing/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Marks a held billing event as looked at. Asks for the administrator's account itself.
// 404 while billing is off.
export const POST = adminHandlers.resolve;
