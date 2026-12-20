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
 * The buyer shows, the seller scans (migration 0116; boards Akcija-qr, Kasa-skeniraj, Sacuvano):
 * GET  /api/offers/public/<offer id>                → { offer }             (anyone)
 * GET  /api/offers/<offer id>/pass                  → { pass }              (the buyer)
 * GET  /api/offers/passes/<pass id>                 → { state, checkCode, at }
 * POST /api/offers/passes/redeem {"token"} | {"businessId","code"} → { redemptionId, offer, name, checkCode, at, first }
 * POST /api/offers/<offer id>/save {"saved": true}  → { saved }
 * GET  /api/offers/saved[?page=]                    → { items, page, hasMore, total }
 *
 * A change comes from this site, as JSON, and names the account its screen was showing.
 */
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

type Options = {
  service: () => OfferService | null;
  publicOffers: (businessId?: string) => Promise<unknown>;
  publicOffer: (offerId: string) => Promise<unknown | null>;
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
      // Only the saved list takes a query, and only its page.
      const savedList = path[0] === "saved" && path.length === 1;
      const page = url.searchParams.get("page") ?? "1";
      if (
        url.search &&
        !(
          savedList &&
          [...url.searchParams.keys()].join() === "page" &&
          /^[1-9]\d{0,3}$/.test(page)
        )
      )
        return reply({ code: "INVALID_REQUEST" }, 400);
      if (path[0] === "public" && path[1] && path.length === 2) {
        if (request.method !== "GET") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        const offer = await options.publicOffer(path[1]);
        return offer ? reply({ offer }) : reply({ code: "OFFER_NOT_FOUND" }, 404);
      }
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
      // "passes" and "saved" stand before the branches that read the first part as an offer.
      if (savedList && get) return reply(await service.saved(request.headers, Number(page)));
      if (a === "passes" && b === "redeem" && path.length === 2 && !get)
        return reply(await service.redeemPass(request.headers, await readBody(request)));
      if (a === "passes" && b && path.length === 2 && get)
        return reply(await service.passState(request.headers, b));
      // A pass is made by a GET (the app's contract), so it must carry the header a link opened
      // from elsewhere cannot send: such a visit would end the code she is showing at the till.
      if (a && b === "pass" && path.length === 2 && get) {
        if (!request.headers.get("X-AhiBizz-Account-ID"))
          return reply({ code: "AUTHENTICATION_REQUIRED" }, 401);
        return reply(await service.pass(request.headers, a));
      }
      if (a && b === "save" && path.length === 2 && !get)
        return reply(await service.save(request.headers, a, await readBody(request)));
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
  publicOffer: async (offerId) => {
    const pool = getAuthDatabasePool();
    return (pool ? await readPublicOffers(pool, { offerId }) : [])[0] ?? null;
  },
  baseURL: () => readAuthConfiguration()?.baseURL ?? null,
});
