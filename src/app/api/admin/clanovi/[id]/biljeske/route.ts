import { adminWrite } from "../../../../../../server/admin/http";
import { addNote, changeReminder } from "../../../../../../server/admin/notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const POST = adminWrite(addNote);
export const PATCH = adminWrite(changeReminder);
