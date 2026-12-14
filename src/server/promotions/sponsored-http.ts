import type { Pool } from "pg";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";
import type { BillingConfig } from "../billing/config";
import { billingService } from "../billing/http";
import { creditsExempt, readPurchaseFacts } from "../billing/orders";
import {
  type BannerCounts,
  type BannerState,
  bannerStates,
  countBanners,
  type DecidedBanner,
  decideBanner,
  listDecidedBanners,
  listPendingBanners,
  type PendingBanner,
  SponsoredRefusal,
  sponsoredImage,
  switchOnInput,
  switchOnPlace,
} from "./sponsored";

/**
 * The HTTP side of "Sponzorisano": the owner switches a place on (`POST /api/checkout/sponsored`,
 * a form because a banner carries its picture), and the administration decides on a banner.
 * The owner's interface is there only while Ahi credits are offered (404 otherwise, and in the
 * Play edition, where /api/checkout does not exist).
 */
function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
// The picture (at most 1 MB) and five short fields.
const bodyLimit = 1048576 + 16384;

export type SponsoredDeps = {
  pool: Pool;
  auth: AuthService;
  config: BillingConfig;
  origin: string;
};

export function createSwitchOnHandler(
  source: () => SponsoredDeps | "off" | null,
  now: () => Date = () => new Date(),
) {
  return async (request: Request): Promise<Response> => {
    try {
      const deps = source();
      if (deps === "off") return reply({ code: "NOT_FOUND" }, 404);
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (!deps) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
      if (request.headers.get("origin") !== deps.origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
        "multipart/form-data"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const declared = Number(request.headers.get("content-length") ?? "");
      if (!Number.isFinite(declared) || declared <= 0)
        return reply({ code: "LENGTH_REQUIRED" }, 411);
      if (declared > bodyLimit) return reply({ code: "REQUEST_TOO_LARGE" }, 413);
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return reply({ code: "INVALID_INPUT" }, 400);
      }
      const input = await switchOnInput(form);
      // The picture is decoded before the transaction, which holds no lock while it works.
      const picture = input.image ? await sponsoredImage(input.image) : null;
      if (!request.headers.get("X-AhiBizz-Account-ID"))
        return reply({ code: "AUTHENTICATION_REQUIRED" }, 401);
      const access = createAccountAccess(deps.auth);
      const signed = await access.session(request.headers);
      if (signed.expectedAccountId !== signed.userId)
        return reply({ code: "ACCOUNT_IDENTITY_CHANGED" }, 401);
      const done = await accountTransaction(deps.pool, async (client) => {
        // The account's row stays locked to the end: one spend at a time per account.
        await access.authority(client, signed);
        const facts = await readPurchaseFacts(client, signed.userId, deps.config);
        if (!facts || creditsExempt(facts)) throw new AccountAccessError(409, "NOT_ELIGIBLE");
        return switchOnPlace(
          client,
          deps.config.mode,
          signed.userId,
          input,
          picture,
          now(),
          facts.founder,
        );
      });
      return reply(done, 201);
    } catch (error) {
      if (error instanceof SponsoredRefusal)
        return reply({ code: error.code, ...error.detail }, error.status);
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "BILLING_UNAVAILABLE" }, 503);
    }
  };
}

export const handleSwitchOn = createSwitchOnHandler(() => {
  const service = billingService();
  if (service === "off" || service === null) return service;
  if (!service.config.creditProducts) return "off";
  return {
    pool: service.pool,
    auth: service.auth,
    config: service.config,
    origin: service.origin,
  };
});

export type SponsoredAdminList = { operatorId: string; counts: BannerCounts } & (
  | { state: "pending"; banners: PendingBanner[]; page: 0; hasMore: false }
  | {
      state: Exclude<BannerState, "pending">;
      banners: DecidedBanner[];
      page: number;
      hasMore: boolean;
    }
);

/**
 * The administration's lists of banners (waiting, approved, rejected; owner 2026-12-11), its
 * decision and the picture for its preview. Each asks for the administrator's account itself;
 * none depends on billing being on, so a banner bought before credits were switched off is still
 * decided.
 */
export function createSponsoredAdmin(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  return {
    async list(
      headers: Headers,
      state: BannerState = "pending",
      page = 0,
    ): Promise<SponsoredAdminList> {
      if (!bannerStates.includes(state)) throw new AccountAccessError(400, "INVALID_INPUT");
      if (!Number.isSafeInteger(page) || page < 0 || page > 9999 || (state === "pending" && page))
        throw new AccountAccessError(400, "INVALID_INPUT");
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true, "read");
        const counts = await countBanners(client);
        if (state === "pending")
          return {
            operatorId: operator.id,
            counts,
            state,
            banners: await listPendingBanners(client),
            page: 0,
            hasMore: false,
          };
        return {
          operatorId: operator.id,
          counts,
          state,
          page,
          ...(await listDecidedBanners(client, state, page)),
        };
      });
    },
    async decide(headers: Headers, orderId: unknown, approve: boolean): Promise<void> {
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true);
        await decideBanner(client, operator.id, orderId, approve, new Date());
      });
    },
    async image(headers: Headers, orderId: string): Promise<Buffer | null> {
      if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(orderId)) return null;
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, session, true, "read");
        const { rows } = await client.query<{ bytes: Buffer }>(
          "SELECT bytes FROM promotion_banner_image WHERE order_id=$1",
          [orderId.toLowerCase()],
        );
        return rows[0]?.bytes ?? null;
      });
    },
  };
}
export function getSponsoredAdmin() {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createSponsoredAdmin(auth, pool) : null;
}
