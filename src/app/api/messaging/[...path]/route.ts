import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleMessagingRequest } from "../../../../server/messaging-http";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleMessagingRequest);
export const POST = administrationWhileClosed(guardedContribution(handleMessagingRequest));
export const PUT = administrationWhileClosed(guardedContribution(handleMessagingRequest));
// Taking back one's own words waits for no rules.
export const DELETE = administrationWhileClosed(handleMessagingRequest);

import { guardedContribution } from "../../../../server/community-rules";
