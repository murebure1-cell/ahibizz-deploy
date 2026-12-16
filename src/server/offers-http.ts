import { AccountAccessError } from "./auth/accounts";
import { readAuthConfiguration } from "./auth/config";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import { createOfferService, type OfferService, readPublicOffers } from "./offers/service";

/**
 * "Akcije s QR kodom" for the website and, later, the native app.
 *
 * GET  /api/offers/public[?business=<id>]          → { offers }            (anyone)
 * GET  /api/offers/businesses/<business id>         → { business, offers, limit }   (its owner)
 * POST /api/offers/businesses/<business id> {offer} → { id }
 * POST /api/offers/<offer id>/end                   → { ended: true }
 * GET  /api/offers/<offer id>/counter               → { offer, code, uses }
 * POST /api/offers/redeem {"token": "…"}            → { redemptionId, offer, name, checkCode, at }
 * POST /api/offers/uses/<use id>/dispute            → { disputed: true }
 * POST /api/offers/businesses/<id>/counter {"percent": 10} → { id, token, percent, expiresAt }
 * GET  /api/offers/counter/<counter discount id>    → { state, name, checkCode, … }
 *
 * A change comes from this site, as JSON, and names the account its screen was showing.
 */
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

type Options = {
  service: () => OfferService | null;
  publicOffers: (businessId?: string) => Promise<unknown>;
  baseURL: () => string | null;
};

async function readBody(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > 4000) throw new AccountAccessError(413, "REQUEST_TOO_LARGE");
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new AccountAccessError(400, "INVALID_REQUEST");
  }
}

export function createOffersHandler(options: Options) {
  return async function offers(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url);
      const path = url.pathname.replace(/^\/api\/offers\/?/, "").split("/");
      if (path[0] === "public" && path.length === 1) {
        if (request.method !== "GET") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        const business = url.searchParams.get("business") ?? undefined;
        return reply({ offers: await options.publicOffers(business) });
      }
      if (url.search) return reply({ code: "INVALID_REQUEST" }, 400);
      const service = options.service();
      const base = options.baseURL();
      if (!service || !base) return reply({ code: "OFFERS_UNAVAILABLE" }, 503);
      if (request.method === "POST") {
        if (request.headers.get("origin") !== new URL(base).origin)
          return reply({ code: "INVALID_ORIGIN" }, 403);
        if (
          request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
          "application/json"
        )
          return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      } else if (request.method !== "GET") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      const get = request.method === "GET";
      const [a, b, c] = path;
      if (a === "businesses" && b && path.length === 2)
        return get
          ? reply(await service.own(request.headers, b))
          : reply(await service.create(request.headers, b, await readBody(request)), 201);
      if (a === "businesses" && b && c === "counter" && path.length === 3 && !get)
        return reply(
          await service.createCounterDiscount(request.headers, b, await readBody(request)),
          201,
        );
      if (a === "counter" && b && path.length === 2 && get)
        return reply(await service.counterDiscountState(request.headers, b));
      if (a === "redeem" && path.length === 1 && !get) {
        const body = (await readBody(request)) as { token?: unknown } | null;
        if (typeof body?.token !== "string" || body.token.length > 80)
          return reply({ code: "OFFER_CODE_INVALID" }, 400);
        return reply(await service.redeem(request.headers, body.token));
      }
      if (a === "uses" && b && c === "dispute" && path.length === 3 && !get)
        return reply(await service.dispute(request.headers, b));
      if (a && b === "end" && path.length === 2 && !get)
        return reply(await service.end(request.headers, a));
      if (a && b === "counter" && path.length === 2 && get)
        return reply(await service.counter(request.headers, a));
      return reply({ code: "NOT_FOUND" }, 404);
    } catch (error) {
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "OFFERS_UNAVAILABLE" }, 503);
    }
  };
}

export const handleOffersRequest = createOffersHandler({
  service: () => {
    const auth = getAuthService(),
      pool = getAuthDatabasePool();
    return auth && pool ? createOfferService(auth, pool) : null;
  },
  publicOffers: async (businessId) => {
    const pool = getAuthDatabasePool();
    return pool ? readPublicOffers(pool, { businessId }) : [];
  },
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
});
