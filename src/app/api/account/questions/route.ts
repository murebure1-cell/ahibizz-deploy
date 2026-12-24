import { administrationWhileClosed } from "../../../../server/closed-api";
import { handleOwnQuestionsRequest } from "../../../../server/own-questions-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = administrationWhileClosed(handleOwnQuestionsRequest);
