import { handleBusinessMediaRequest } from "../../../../server/business-media-http";
import { administrationWhileClosed } from "../../../../server/closed-api";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleBusinessMediaRequest);
export const PUT = administrationWhileClosed(guardedContribution(handleBusinessMediaRequest));
export const DELETE = administrationWhileClosed(handleBusinessMediaRequest);

import { guardedContribution } from "../../../../server/community-rules";
