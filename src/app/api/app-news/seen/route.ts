import { handleAppNewsRequest } from "../../../../server/app-news";
import { administrationWhileClosed } from "../../../../server/closed-api";
export const dynamic = "force-dynamic";
export const POST = administrationWhileClosed(handleAppNewsRequest);
