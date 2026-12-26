import { adminRead, adminWrite } from "../../../../../server/admin/http";
import { deleteTemplate, readTemplates, saveTemplate } from "../../../../../server/mailbox/drafts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("templates", readTemplates);
export const POST = adminWrite(saveTemplate);
export const DELETE = adminWrite(deleteTemplate);
