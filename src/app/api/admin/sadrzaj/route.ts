import { readContent } from "../../../../server/admin/content";
import { adminRead } from "../../../../server/admin/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("content", readContent);
