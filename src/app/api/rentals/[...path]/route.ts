import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleRentalRequest } from "../../../../server/rentals-http";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleRentalRequest);
export const POST = administrationWhileClosed(guardedContribution(handleRentalRequest));

import { guardedContribution } from "../../../../server/community-rules";
