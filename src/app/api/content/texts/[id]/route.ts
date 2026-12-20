import { appText, appTextId } from "../../../../../lib/app-texts";
import { getTranslator } from "../../../../../server/i18n";

export const dynamic = "force-dynamic";

/** GET /api/content/texts/uslovi|licence: a text of the Play app, in the device's language. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = appTextId((await context.params).id);
  const headers = { "Cache-Control": "no-store" };
  if (new URL(request.url).search)
    return Response.json({ code: "INVALID_TEXT_QUERY" }, { status: 400, headers });
  if (!id) return Response.json({ code: "TEXT_NOT_FOUND" }, { status: 404, headers });
  return Response.json({ text: appText(id, await getTranslator()) }, { headers });
}
