import { administrationWhileClosed } from "../../../../server/closed-api";
import { guardedContribution } from "../../../../server/community-rules";
import { handleJobsRequest } from "../../../../server/jobs-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// While the app is closed only the administration reaches this (server/closed-api.ts); in the
// Play edition a job profile and an ad are contributions under the community rules.
export const GET = administrationWhileClosed(handleJobsRequest);
export const POST = administrationWhileClosed(guardedContribution(handleJobsRequest));
