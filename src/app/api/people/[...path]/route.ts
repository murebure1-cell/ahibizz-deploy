import { administrationWhileClosed } from "../../../../server/closed-api";
import { handlePeopleRequest } from "../../../../server/people-http";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handlePeopleRequest);
export const PATCH = administrationWhileClosed(guardedContribution(handlePeopleRequest));
export const PUT = administrationWhileClosed(guardedContribution(handlePeopleRequest));
export const DELETE = administrationWhileClosed(handlePeopleRequest);

import { guardedContribution } from "../../../../server/community-rules";
