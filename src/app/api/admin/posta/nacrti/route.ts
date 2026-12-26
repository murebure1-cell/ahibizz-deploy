import { adminRead, adminWrite } from "../../../../../server/admin/http";
import { deleteDraft, readDrafts, saveDraft } from "../../../../../server/mailbox/drafts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("drafts", readDrafts);
export const POST = adminWrite(saveDraft);
export const DELETE = adminWrite(deleteDraft);
