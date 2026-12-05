import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleStayRequest } from "../../../../server/stays-http";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleStayRequest);
export const POST = administrationWhileClosed(guardedContribution(handleStayRequest));

import { guardedContribution } from "../../../../server/community-rules";
