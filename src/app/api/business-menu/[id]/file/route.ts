import { menuLimits } from "../../../../../lib/business-menu";
import { AccountAccessError, createAccountAccess } from "../../../../../server/auth/accounts";
import { readAuthConfiguration } from "../../../../../server/auth/config";
import { getAuthDatabasePool, getAuthService } from "../../../../../server/auth/service";
import {
  deleteOwnMenuFile,
  menuFilePage,
  putOwnMenuFile,
} from "../../../../../server/business-menu";
import { administrationWhileClosed } from "../../../../../server/closed-api";
import { guardedContribution } from "../../../../../server/community-rules";
import { ModerationError } from "../../../../../server/moderation/validation";
import { readModerationImage } from "../../../../../server/moderation-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The menu as a file, "PDF ili slike" (migration 0121).
 * PUT    /api/business-menu/{id}/file?page=1   one image (page 1 to 8) or one PDF (page 1) → { file }
 * DELETE /api/business-menu/{id}/file[?page=1] one page, or everything                    → { file }
 */
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
type Params = { params: Promise<{ id: string }> };

/** The body of a PDF upload, read no further than the limit. */
async function readPdf(request: Request): Promise<Uint8Array> {
  const reader = request.body?.getReader();
  if (!reader) throw new AccountAccessError(400, "INVALID_MENU_FILE");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > menuLimits.pdfBytes) {
        await reader.cancel();
        throw new AccountAccessError(413, "MEDIA_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
}

async function handle(request: Request, { params }: Params) {
  const configuration = readAuthConfiguration(),
    auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!configuration || !auth || !pool) return reply({ code: "MENU_UNAVAILABLE" }, 503);
  if (request.headers.get("origin") !== new URL(configuration.baseURL).origin)
    return reply({ code: "INVALID_ORIGIN" }, 403);
  try {
    const url = new URL(request.url);
    if (
      [...url.searchParams.keys()].some((key) => key !== "page") ||
      url.searchParams.getAll("page").length > 1
    )
      return reply({ code: "INVALID_MENU_FILE" }, 400);
    const id = (await params).id;
    if (request.method === "DELETE")
      return reply({
        file: await deleteOwnMenuFile(
          auth,
          pool,
          request.headers,
          id,
          menuFilePage(url.searchParams.get("page"), null),
        ),
      });
    const page = menuFilePage(url.searchParams.get("page"), 1);
    // Nobody's upload is read before she is signed in.
    await createAccountAccess(auth).session(request.headers);
    const pdf =
      request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() ===
      "application/pdf";
    const bytes = pdf ? await readPdf(request) : await readModerationImage(request);
    return reply({
      file: await putOwnMenuFile(
        auth,
        pool,
        request.headers,
        id,
        page,
        pdf ? "pdf" : "image",
        bytes,
      ),
    });
  } catch (error) {
    return error instanceof AccountAccessError || error instanceof ModerationError
      ? reply({ code: error.code }, error.status)
      : reply({ code: "MENU_UNAVAILABLE" }, 503);
  }
}

// While the app is closed only the administration reaches this (server/closed-api.ts).
export const PUT = administrationWhileClosed((request: Request, context: Params) =>
  guardedContribution((r) => handle(r, context))(request),
);
export const DELETE = administrationWhileClosed(handle);
