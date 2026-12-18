import { AccountAccessError } from "../../../../server/auth/accounts";
import { readAuthConfiguration } from "../../../../server/auth/config";
import { getAuthDatabasePool, getAuthService } from "../../../../server/auth/service";
import { administrationWhileClosed } from "../../../../server/closed-api";
import { guardedContribution } from "../../../../server/community-rules";
import {
  deleteOwnOfferItem,
  readOwnOffer,
  readPublicOffer,
  saveOwnOfferItem,
} from "../../../../server/offer-items";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * "Ponuda" of a business: products and add-ons (2026-12-18).
 * GET  /api/ponuda/public/{businessId}             → { products, addons }
 * GET  /api/ponuda/owner/{businessId}              → { business, items, limit }
 * POST /api/ponuda/owner/{businessId}              → { item }      (expectedVersion 0 adds)
 * POST /api/ponuda/delete/{businessId}/{itemId}    → { deleted }   ({ expectedVersion })
 */
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
type Params = { params: Promise<{ path: string[] }> };

async function handle(request: Request, { params }: Params) {
  const auth = getAuthService(),
    pool = getAuthDatabasePool(),
    configuration = readAuthConfiguration();
  if (!auth || !pool || !configuration) return reply({ code: "OFFER_UNAVAILABLE" }, 503);
  const [area, businessId, itemId, ...rest] = (await params).path;
  if (!area || !businessId || rest.length) return reply({ code: "NOT_FOUND" }, 404);
  try {
    if (request.method === "GET") {
      if (itemId) return reply({ code: "NOT_FOUND" }, 404);
      if (area === "public") return reply(await readPublicOffer(pool, businessId));
      if (area === "owner")
        return reply(await readOwnOffer(auth, pool, request.headers, businessId));
      return reply({ code: "NOT_FOUND" }, 404);
    }
    if (!((area === "owner" && !itemId) || (area === "delete" && itemId)))
      return reply({ code: "NOT_FOUND" }, 404);
    if (request.headers.get("origin") !== new URL(configuration.baseURL).origin)
      return reply({ code: "INVALID_ORIGIN" }, 403);
    if (
      request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
      "application/json"
    )
      return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
    let body: unknown;
    try {
      const text = await request.text();
      if (text.length > 16_000) return reply({ code: "INVALID_OFFER_ITEM" }, 400);
      body = JSON.parse(text);
    } catch {
      return reply({ code: "INVALID_OFFER_ITEM" }, 400);
    }
    if (area === "owner")
      return reply({ item: await saveOwnOfferItem(auth, pool, request.headers, businessId, body) });
    return reply(
      await deleteOwnOfferItem(auth, pool, request.headers, businessId, itemId as string, body),
    );
  } catch (error) {
    return error instanceof AccountAccessError
      ? reply({ code: error.code }, error.status)
      : reply({ code: "OFFER_UNAVAILABLE" }, 503);
  }
}

// While the app is closed only the administration reaches this (server/closed-api.ts).
export const GET = administrationWhileClosed(handle);
export const POST = administrationWhileClosed((request: Request, context: Params) =>
  guardedContribution((r) => handle(r, context))(request),
);
