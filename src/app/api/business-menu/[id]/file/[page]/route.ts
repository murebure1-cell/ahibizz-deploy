import { getAuthDatabasePool, getAuthService } from "../../../../../../server/auth/service";
import { menuFileResponse, readMenuFilePage } from "../../../../../../server/business-menu";
import { administrationWhileClosed } from "../../../../../../server/closed-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function refused(status: number, code: string) {
  return Response.json({ code }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * GET /api/business-menu/{id}/file/{page}?v= : one page of the menu's file (migration 0121), for
 * everyone while the business is public and for its owner before that. A picture is WebP. A PDF
 * is whatever its owner sent, so it is only ever a download: never inline, never sniffed.
 */
async function handleGet(
  request: Request,
  { params }: { params: Promise<{ id: string; page: string }> },
) {
  const pool = getAuthDatabasePool();
  if (!pool) return refused(503, "MENU_UNAVAILABLE");
  const { id, page } = await params;
  const url = new URL(request.url);
  if (
    !/^[1-8]$/.test(page) ||
    url.searchParams.getAll("v").length > 1 ||
    [...url.searchParams.keys()].some((key) => key !== "v")
  )
    return refused(404, "NOT_FOUND");
  try {
    let found = await readMenuFilePage(pool, id, Number(page), null);
    if (!found) {
      // Not public: only its owner reads it, from a live session.
      const session = await getAuthService()
        ?.api.getSession({ headers: request.headers })
        .catch(() => null);
      if (session?.user?.id)
        found = await readMenuFilePage(pool, id, Number(page), session.user.id);
    }
    if (!found) return refused(404, "NOT_FOUND");
    return menuFileResponse(found, url.searchParams.get("v"));
  } catch {
    return refused(503, "MENU_UNAVAILABLE");
  }
}

// While the app is closed only the administration reaches this (server/closed-api.ts).
export const GET = administrationWhileClosed(handleGet);
