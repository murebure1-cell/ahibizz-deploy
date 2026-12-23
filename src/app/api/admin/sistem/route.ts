import { adminRead } from "../../../../server/admin/http";
import { readAdminSystem } from "../../../../server/admin/system";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("system", readAdminSystem);
