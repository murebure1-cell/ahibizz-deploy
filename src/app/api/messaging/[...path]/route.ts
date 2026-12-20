import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleMessagingRequest } from "../../../../server/messaging-http";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleMessagingRequest);
export const POST = administrationWhileClosed(guardedContribution(handleMessagingRequest));
export const PUT = administrationWhileClosed(guardedContribution(handleMessagingRequest));

import { guardedContribution } from "../../../../server/community-rules";
