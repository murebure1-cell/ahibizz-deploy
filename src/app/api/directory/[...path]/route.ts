import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleDirectoryRequest } from "../../../../server/directory-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleDirectoryRequest);
export const POST = administrationWhileClosed(guardedContribution(handleDirectoryRequest));
export const PATCH = administrationWhileClosed(guardedContribution(handleDirectoryRequest));
export const DELETE = administrationWhileClosed(guardedContribution(handleDirectoryRequest));

import { guardedContribution } from "../../../../server/community-rules";
