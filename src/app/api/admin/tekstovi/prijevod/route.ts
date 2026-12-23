import { wordsProblem } from "../../../../../lib/content-texts";
import { translatedLocales } from "../../../../../lib/landing-editor";
import { adminWrite } from "../../../../../server/admin/http";
import { readTranslationRequest } from "../../../../../server/admin/texts";
import { translateLandingText } from "../../../../../server/landing-content";
import { logUnavailable } from "../../../../../server/system-log";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const check = adminWrite(async (_client, { body }) => readTranslationRequest(body));
/** A proposal for the form; nothing is stored. The database does not wait for the translation. */
export async function POST(...given: Parameters<typeof check>): Promise<Response> {
  const checked = await check(...given);
  if (!checked.ok) return checked;
  const { source, bs } = (await checked.json()) as { source: string; bs: string };
  const made: Awaited<ReturnType<typeof translateLandingText>> = await translateLandingText(
    source,
    bs,
  ).catch((error: unknown) => {
    logUnavailable("Text translation", error);
    return {};
  });
  const words = Object.fromEntries(
    translatedLocales.flatMap((locale) => {
      const said = made[locale];
      return said && !wordsProblem(source, said) ? [[locale, said]] : [];
    }),
  );
  return Response.json({ words }, { headers: { "Cache-Control": "no-store" } });
}
