import { addAidPayment, voidAid } from "../../../../../server/admin/aid";
import { adminWrite } from "../../../../../server/admin/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = adminWrite(addAidPayment);
export const DELETE = adminWrite(voidAid);
