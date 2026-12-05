import { handleBusinessDetailsRequest } from "../../../../server/business-details-http";
import { administrationWhileClosed } from "../../../../server/closed-api";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleBusinessDetailsRequest);
export const PUT = administrationWhileClosed(guardedContribution(handleBusinessDetailsRequest));

import { guardedContribution } from "../../../../server/community-rules";
