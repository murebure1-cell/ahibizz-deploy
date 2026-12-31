import { addAid, readAdminAids } from "../../../../server/admin/aid";
import { adminRead, adminWrite } from "../../../../server/admin/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("aid", (client) => readAdminAids(client));
export const POST = adminWrite(addAid);
