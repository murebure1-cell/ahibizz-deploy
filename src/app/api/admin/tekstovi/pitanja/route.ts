import { adminRead } from "../../../../../server/admin/http";
import { readHelp } from "../../../../../server/admin/texts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("topics", readHelp);
