import { revalidateTag } from "next/cache";
import { readTextView } from "../../../../lib/content-texts";
import { adminRead, adminWrite } from "../../../../server/admin/http";
import { readTexts, saveText } from "../../../../server/admin/texts";
import { contentTextsTag } from "../../../../server/content-texts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = adminRead("texts", (client, { url }) =>
  readTexts(client, readTextView(url.searchParams)),
);

const save = adminWrite(saveText);
export async function POST(...given: Parameters<typeof save>): Promise<Response> {
  const response = await save(...given);
  // Only a stored change: the next page anybody opens reads it.
  if (response.ok) revalidateTag(contentTextsTag, { expire: 0 });
  return response;
}
