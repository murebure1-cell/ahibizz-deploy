import type { Pool, PoolClient } from "pg";
import { readAuthConfiguration } from "../auth";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";
import { type BillingConfig, creditsMode } from "../billing/config";
import { readCredits } from "../billing/credits";
import { billingService } from "../billing/http";
import { creditsExempt, readPurchaseFacts } from "../billing/orders";
import {
  decideBanner,
  listPendingBanners,
  type PendingBanner,
  readSponsoredPlacements,
  readSponsoredState,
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
  /** Only the billing mode the credits are kept in is read. */
  config: Pick<BillingConfig, "mode">;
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
      if (!request.headers.get("X-AhiBizz-Account-ID"))
        return reply({ code: "AUTHENTICATION_REQUIRED" }, 401);
      const access = createAccountAccess(deps.auth);
      const signed = await access.session(request.headers);
      if (signed.expectedAccountId !== signed.userId)
        return reply({ code: "ACCOUNT_IDENTITY_CHANGED" }, 401);
      const buyer = async (client: PoolClient, lock: "read" | "write") => {
        await access.authority(client, signed, false, lock);
        const facts = await readPurchaseFacts(client, signed.userId, deps.config);
        if (!facts || creditsExempt(facts)) throw new AccountAccessError(409, "NOT_ELIGIBLE");
        return facts;
      };
      // Asked before the form is read, so only a buyer makes the server decode a picture.
      await accountTransaction(deps.pool, (client) => buyer(client, "read"));
      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return reply({ code: "INVALID_INPUT" }, 400);
      }
      const input = await switchOnInput(form);
      // The picture is decoded before the transaction, which holds no lock while it works.
      const picture = input.image ? await sponsoredImage(input.image) : null;
      const done = await accountTransaction(deps.pool, async (client) => {
        // The account's row stays locked to the end: one spend at a time per account.
        const facts = await buyer(client, "write");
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

/*
 * The app's "Ahi krediti" and "Sponzorisano" (`/api/credits`, `/api/credits/sponsored`), in both
 * editions: the Play edition shows and spends credits but never buys them (the owner's decision
 * of 2026-12-19), so these carry no price in money, no pack and no checkout. They exist wherever
 * credits do (creditsMode), and answer 404 otherwise.
 */
export function creditDeps(): SponsoredDeps | "off" | null {
  const mode = creditsMode();
  if (!mode) return "off";
  try {
    const auth = getAuthService();
    const pool = getAuthDatabasePool();
    const origin = readAuthConfiguration()?.baseURL;
    if (!auth || !pool || !origin) return null;
    return { pool, auth, config: { mode }, origin: new URL(origin).origin };
  } catch {
    return null;
  }
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function createCreditReads(
  source: () => SponsoredDeps | "off" | null,
  now: () => Date = () => new Date(),
) {
  /** The signed-in member's read, the account checked like every other; never for the administration. */
  const read =
    (
      query: (url: URL) => string | null,
      body: (
        deps: SponsoredDeps,
        client: PoolClient,
        userId: string,
        unlimited: boolean,
        asked: string | null,
      ) => Promise<unknown>,
    ) =>
    async (request: Request): Promise<Response> => {
      try {
        const deps = source();
        if (deps === "off") return reply({ code: "NOT_FOUND" }, 404);
        if (request.method !== "GET") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
        if (!deps) return reply({ code: "BILLING_UNAVAILABLE" }, 503);
        const asked = query(new URL(request.url));
        if (!request.headers.get("X-AhiBizz-Account-ID"))
          return reply({ code: "AUTHENTICATION_REQUIRED" }, 401);
        const access = createAccountAccess(deps.auth);
        const signed = await access.session(request.headers);
        if (signed.expectedAccountId !== signed.userId)
          return reply({ code: "ACCOUNT_IDENTITY_CHANGED" }, 401);
        const answer = await accountTransaction(deps.pool, async (client) => {
          await access.authority(client, signed, false, "read");
          const facts = await readPurchaseFacts(client, signed.userId, deps.config);
          if (!facts || creditsExempt(facts)) throw new AccountAccessError(409, "NOT_ELIGIBLE");
          return body(deps, client, signed.userId, facts.founder, asked);
        });
        return reply(answer);
      } catch (error) {
        if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
        return reply({ code: "BILLING_UNAVAILABLE" }, 503);
      }
    };
  const noQuery = (url: URL) => {
    if (url.search) throw new AccountAccessError(400, "INVALID_INPUT");
    return null;
  };
  const businessQuery = (url: URL) => {
    const keys = [...url.searchParams.keys()];
    if (keys.some((key) => key !== "business") || keys.length > 1)
      throw new AccountAccessError(400, "INVALID_INPUT");
    const asked = url.searchParams.get("business");
    if (asked === null) return null;
    if (!uuid.test(asked)) throw new AccountAccessError(400, "INVALID_INPUT");
    return asked.toLowerCase();
  };
  return {
    /** `GET /api/credits`: the balance and the latest twenty changes; no pack, no order. */
    credits: read(noQuery, async (deps, client, userId, unlimited) => {
      const { balance, history } = await readCredits(client, deps.config, userId);
      return { balance, ...(unlimited ? { unlimited: true } : {}), history };
    }),
    /**
     * `GET /api/credits/sponsored[?business=<id>]`: prices in credits, the four places of one
     * published business (the first when none is asked) and the owner's places on all of them.
     */
    sponsored: read(businessQuery, async (deps, client, userId, unlimited, asked) => {
      const at = now();
      const state = await readSponsoredState(client, deps.config.mode, userId, asked, at);
      if (!state) throw new AccountAccessError(503, "PRICE_UNAVAILABLE");
      if (asked && state.business?.id !== asked)
        throw new AccountAccessError(404, "BUSINESS_NOT_FOUND");
      return {
        ...state,
        ...(unlimited ? { unlimited: true } : {}),
        placements: await readSponsoredPlacements(client, deps.config.mode, userId, at),
      };
    }),
  };
}
export const creditReads = createCreditReads(creditDeps);
/** `POST /api/credits/sponsored`: the same switch as the web's, wherever credits exist. */
export const handleAppSwitchOn = createSwitchOnHandler(creditDeps);

/**
 * The administration's list of banners waiting for approval, its decision and the picture for
 * its preview. Each asks for the administrator's account itself; none depends on billing being
 * on, so a banner bought before credits were switched off is still decided.
 */
export function createSponsoredAdmin(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  return {
    async list(headers: Headers): Promise<{ operatorId: string; banners: PendingBanner[] }> {
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true, "read");
        return { operatorId: operator.id, banners: await listPendingBanners(client) };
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
