import { handleAccountRequest } from "../../../../server/account-http";
import { administrationWhileClosed } from "../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleAccountRequest);
