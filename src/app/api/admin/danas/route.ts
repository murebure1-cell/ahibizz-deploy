import { readAdminHome } from "../../../../server/admin/home";
import { adminRead } from "../../../../server/admin/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("home", readAdminHome);
