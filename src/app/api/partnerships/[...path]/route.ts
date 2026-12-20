import { administrationWhileClosed } from "../../../../server/closed-api";
import { guardedContribution } from "../../../../server/community-rules";
import { handlePartnershipsRequest } from "../../../../server/partnerships-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// While the app is closed only the administration reaches this (server/closed-api.ts); in the
// Play edition a partner rating is a contribution under the community rules.
export const GET = administrationWhileClosed(handlePartnershipsRequest);
export const POST = administrationWhileClosed(guardedContribution(handlePartnershipsRequest));
