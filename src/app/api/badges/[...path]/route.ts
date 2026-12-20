import { handleBadgesRequest } from "../../../../server/badges-http";
import { administrationWhileClosed } from "../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// While the app is closed only the administration reaches this (server/closed-api.ts). Nothing
// here is a contribution: badges are counted by the server, never written by a member.
export const GET = administrationWhileClosed(handleBadgesRequest);
export const POST = administrationWhileClosed(handleBadgesRequest);
