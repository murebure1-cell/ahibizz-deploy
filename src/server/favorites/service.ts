import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { type FavoriteCommand, favoriteId } from "../../lib/favorites";
import {
  AccountAccessError,
  createAccountAccess,
  freshSession,
  lockAccounts,
} from "../auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";
import { listDirectory, publicDto } from "../directory/read-service";
import { inTransaction } from "../transaction";

export class FavoritesAccessError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
function fail(status: number, code: string): never {
  throw new FavoritesAccessError(status, code);
}
export function favoriteIds(ids: unknown): string[] {
  if (
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 50 ||
    ids.some((id) => !favoriteId(id)) ||
    new Set(ids.map((id) => id.toLowerCase())).size !== ids.length
  )
    fail(400, "INVALID_FAVORITE_INPUT");
  return ids.map((id) => id.toLowerCase());
}
export function favoriteCommand(value: unknown): FavoriteCommand {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail(400, "INVALID_FAVORITE_INPUT");
  const v = value as FavoriteCommand;
  if (
    Object.keys(v).length !== 3 ||
    Object.keys(v).some((k) => !["saved", "expectedVersion", "idempotencyKey"].includes(k)) ||
    typeof v.saved !== "boolean" ||
    !Number.isInteger(v.expectedVersion) ||
    v.expectedVersion < 0 ||
    v.expectedVersion > 2147483646 ||
    !favoriteId(v.idempotencyKey)
  )
    fail(400, "INVALID_FAVORITE_INPUT");
  return {
    saved: v.saved,
    expectedVersion: v.expectedVersion,
    idempotencyKey: v.idempotencyKey.toLowerCase(),
  };
}
type State = { businessId: string; saved: boolean; version: number };
async function safe<T>(body: () => Promise<T>): Promise<T> {
  try {
    return await body();
  } catch (error) {
    if (error instanceof FavoritesAccessError) throw error;
    if (error instanceof AccountAccessError)
      throw new FavoritesAccessError(error.status, error.code);
    throw new FavoritesAccessError(503, "FAVORITES_UNAVAILABLE");
  }
}
const transaction = <T>(pool: Pool, body: (client: PoolClient) => Promise<T>): Promise<T> =>
  safe(() => inTransaction(pool, body));
const publicEligibility = `b.status='published' AND u.approval='approved' AND u."emailVerified"=true AND u.role IN ('member','owner')`;
export function createFavoritesService({ auth, pool }: { auth: AuthService; pool: Pool }) {
  const access = createAccountAccess(auth);
  /** `required`: the request has to name the account its screen was drawn for. */
  const session = (headers: Headers, required = false) =>
    safe(async () => {
      if (required && !headers.get("X-AhiBizz-Account-ID")) fail(400, "INVALID_FAVORITE_INPUT");
      return access.session(headers);
    });
  return {
    async states(headers: Headers, idsInput: unknown) {
      const ids = favoriteIds(idsInput),
        signed = await session(headers);
      return transaction(pool, async (client) => {
        const actor = await access.authority(client, signed, false, "read");
        const items = (
          await client.query<State>(
            `SELECT b.id AS "businessId",COALESCE(f.saved,false) AS saved,COALESCE(f.version,0) AS version FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id LEFT JOIN business_favorite f ON f.business_id=b.id AND f.user_id=$1 WHERE b.id=ANY($2::uuid[]) AND ${publicEligibility} ORDER BY b.id`,
            [actor.id, ids],
          )
        ).rows;
        return { accountId: actor.id, items };
      });
    },
    async list(headers: Headers, page = 1) {
      if (!Number.isInteger(page) || page < 1 || page > 1000) fail(400, "INVALID_FAVORITE_INPUT");
      const signed = await session(headers, true);
      return transaction(pool, async (client) => {
        const actor = await access.authority(client, signed, false, "read");
        const result = await listDirectory(
          client,
          { page, pageSize: 20 },
          `${publicEligibility} AND EXISTS(SELECT 1 FROM business_favorite f WHERE f.business_id=b.id AND f.user_id=$1 AND f.saved)`,
          [actor.id],
          true,
        );
        // The same rows the list reads, counted, and each one's version so the list can unsave.
        const saved = await client.query<{ id: string; version: number }>(
          `SELECT f.business_id AS id,f.version FROM business_favorite f JOIN directory_business b ON b.id=f.business_id JOIN auth_user u ON u.id=b.owner_user_id WHERE f.user_id=$1 AND f.saved AND b.deleted_at IS NULL AND ${publicEligibility}`,
          [actor.id],
        );
        const versions = new Map(saved.rows.map((row) => [row.id, row.version]));
        return {
          accountId: actor.id,
          ...result,
          items: result.items.map((item) => ({
            ...publicDto(item),
            favoriteVersion: versions.get(item.id) ?? 0,
          })),
          total: saved.rows.length,
        };
      });
    },
    async set(headers: Headers, businessId: string, value: unknown) {
      if (!favoriteId(businessId)) fail(400, "INVALID_FAVORITE_INPUT");
      const id = businessId.toLowerCase(),
        command = favoriteCommand(value),
        signed = await session(headers, true);
      const fingerprint = createHash("sha256")
        .update(JSON.stringify({ id, ...command }))
        .digest("hex");
      return transaction(pool, async (client) => {
        const hint = (
          await client.query<{ owner_user_id: string }>(
            "SELECT owner_user_id FROM directory_business WHERE id=$1",
            [id],
          )
        ).rows[0];
        if (!hint) fail(404, "BUSINESS_NOT_FOUND");
        const { actor } = await lockAccounts(client, signed, [hint.owner_user_id]);
        const b = (
          await client.query<{ owner_user_id: string }>(
            "SELECT owner_user_id FROM directory_business WHERE id=$1 FOR UPDATE",
            [id],
          )
        ).rows[0];
        if (!b || b.owner_user_id !== hint.owner_user_id) fail(409, "VERSION_CONFLICT");
        const before = (
          await client.query<State>(
            'SELECT business_id AS "businessId",saved,version FROM business_favorite WHERE user_id=$1 AND business_id=$2 FOR UPDATE',
            [actor.id, id],
          )
        ).rows[0];
        const visible = Boolean(
          (
            await client.query(
              `SELECT b.id FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id WHERE b.id=$1 AND ${publicEligibility}`,
              [id],
            )
          ).rowCount,
        );
        if (!visible && (command.saved || !before)) fail(404, "BUSINESS_NOT_FOUND");
        await freshSession(client, signed);
        const receipt = (
          await client.query<{
            fingerprint: string;
            result_version: number;
            result_saved: boolean;
          }>(
            "SELECT fingerprint,result_version,result_saved FROM business_favorite_command WHERE user_id=$1 AND request_id=$2",
            [actor.id, command.idempotencyKey],
          )
        ).rows[0];
        if (receipt) {
          if (receipt.fingerprint !== fingerprint) fail(409, "IDEMPOTENCY_CONFLICT");
          if (before?.version !== receipt.result_version || before.saved !== receipt.result_saved)
            fail(409, "VERSION_CONFLICT");
          return { accountId: actor.id, items: [before] };
        }
        if ((before?.version ?? 0) !== command.expectedVersion) fail(409, "VERSION_CONFLICT");
        const after = (
          await client.query<State>(
            'INSERT INTO business_favorite(user_id,business_id,saved,version) VALUES($1,$2,$3,1) ON CONFLICT(user_id,business_id) DO UPDATE SET saved=EXCLUDED.saved,version=business_favorite.version+1,updated_at=now() RETURNING business_id AS "businessId",saved,version',
            [actor.id, id, command.saved],
          )
        ).rows[0];
        if (!after) fail(409, "VERSION_CONFLICT");
        await client.query(
          "INSERT INTO business_favorite_command(user_id,request_id,business_id,fingerprint,result_version,result_saved) VALUES($1,$2,$3,$4,$5,$6)",
          [actor.id, command.idempotencyKey, id, fingerprint, after.version, after.saved],
        );
        return { accountId: actor.id, items: [after] };
      });
    },
  };
}
export type FavoritesService = ReturnType<typeof createFavoritesService>;
let shared: FavoritesService | undefined;
export function getFavoritesService() {
  if (shared) return shared;
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!auth || !pool) return null;
  shared = createFavoritesService({ auth, pool });
  return shared;
}
