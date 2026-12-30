import type { Pool, PoolClient } from "pg";
import { cache } from "react";
import {
  featuredAfter,
  type HomeFeaturedAdmin,
  type HomeFeaturedCandidate,
  type HomeFeaturedMove,
  homeFeaturedLimit,
  homeFeaturedSearchLimit,
  readFeaturedBusiness,
  readFeaturedQuery,
} from "../lib/home-featured";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";
import { type Database, getDatabase } from "./db";
import { publicBusinessWhere } from "./directory/public-rule";
import {
  dto,
  foldedSearch,
  publicColumns,
  publicDto,
  type Row,
  searchPattern,
} from "./directory/read-service";
import type { PublicDirectoryBusiness } from "./directory/types";
import { shareReads } from "./shared-read";

/**
 * "Istaknuto" on the home (migration 0075): chosen by the administration alone. No price,
 * payment, package or promotion order is read or written here, and nothing is granted: being
 * chosen is no identity or Halal badge and no verification.
 */

/**
 * The chosen businesses still in public view, in their order: the same conditions as the
 * search and the home rows. With a viewer (`$1`), a business whose owner the viewer blocked
 * is passed over, as the home rows pass it over.
 */
function publicFeaturedQuery(blockViewer: boolean) {
  return `SELECT ${publicColumns}
    FROM home_featured f
    JOIN directory_business b ON b.id = f.business_id
    JOIN auth_user u ON u.id = b.owner_user_id
   WHERE ${publicBusinessWhere}${
     blockViewer
       ? `
     AND NOT EXISTS (SELECT 1 FROM people_block pb
       WHERE pb.actor_id = $1 AND pb.target_id = b.owner_user_id AND pb.blocked)`
       : ""
   }
   ORDER BY f.position, f.business_id
   LIMIT ${homeFeaturedLimit}`;
}
export const publicHomeFeaturedSql = publicFeaturedQuery(false);
export const viewerHomeFeaturedSql = publicFeaturedQuery(true);

/** The chosen businesses for the home, marked "Istaknuto" (and nothing more). */
export async function readPublicHomeFeatured(
  database: Pick<Database, "query">,
  blockViewer: string | null = null,
): Promise<PublicDirectoryBusiness[]> {
  const { rows } = blockViewer
    ? await database.query(viewerHomeFeaturedSql, [blockViewer])
    : await database.query(publicHomeFeaturedSql);
  return (rows as Row[]).map((row) => ({ ...publicDto(dto(row)), featured: true }));
}

const adminSql = `SELECT f.business_id AS "businessId", f.position, b.title, c.name AS category,
    b.city, (${publicBusinessWhere}) AS public, f.chosen_at AS "chosenAt"
  FROM home_featured f
  JOIN directory_business b ON b.id = f.business_id
  JOIN auth_user u ON u.id = b.owner_user_id
  LEFT JOIN directory_category c ON c.id = b.category_id
  ORDER BY f.position`;

type AdminRow = Omit<HomeFeaturedAdmin, "chosenAt"> & { chosenAt: Date };

async function chosen(client: PoolClient): Promise<HomeFeaturedAdmin[]> {
  const { rows } = await client.query<AdminRow>(adminSql);
  return rows.map((row) => ({ ...row, chosenAt: new Date(row.chosenAt).toISOString() }));
}

type Change =
  | { add: string }
  | { remove: string }
  | { move: string; direction: HomeFeaturedMove }
  | { set: readonly string[] };

export function createHomeFeaturedStore(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  const target = (id: unknown) => {
    const found = typeof id === "string" ? readFeaturedBusiness(id) : null;
    if (!found) throw new AccountAccessError(400, "INVALID_REQUEST");
    return found;
  };

  /** One change to the list, made whole: the list is read and written under one lock. */
  async function change(headers: Headers, wanted: Change) {
    const session = await access.session(headers);
    return accountTransaction(pool, async (client) => {
      const operator = await access.authority(client, session, true);
      // Two administrators changing the list at once take turns.
      await client.query("LOCK TABLE home_featured IN EXCLUSIVE MODE");
      const { rows: current } = await client.query<{
        businessId: string;
        chosenBy: string | null;
        chosenAt: Date;
      }>(
        `SELECT business_id AS "businessId", chosen_by AS "chosenBy", chosen_at AS "chosenAt"
           FROM home_featured ORDER BY position`,
      );
      const ids = current.map((row) => row.businessId);
      if ("add" in wanted && ids.includes(wanted.add))
        throw new AccountAccessError(409, "FEATURED_DUPLICATE");
      if ("move" in wanted && !ids.includes(wanted.move))
        throw new AccountAccessError(404, "FEATURED_NOT_FOUND");
      if ("remove" in wanted && !ids.includes(wanted.remove))
        throw new AccountAccessError(404, "FEATURED_NOT_FOUND");
      const next = featuredAfter(ids, wanted);
      if (!next)
        throw new AccountAccessError(
          409,
          "set" in wanted && new Set(wanted.set).size !== wanted.set.length
            ? "FEATURED_DUPLICATE"
            : "FEATURED_FULL",
        );
      const added = next.filter((id) => !ids.includes(id));
      if (added.length) {
        // Only a business in public view can be chosen.
        const { rows } = await client.query<{ id: string }>(
          `SELECT b.id FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
            WHERE b.id = ANY($1::uuid[]) AND ${publicBusinessWhere}`,
          [added],
        );
        if (rows.length !== added.length) throw new AccountAccessError(404, "BUSINESS_NOT_FOUND");
      }
      const kept = new Map(current.map((row) => [row.businessId, row]));
      await client.query("DELETE FROM home_featured");
      for (const [position, id] of next.entries()) {
        const before = kept.get(id);
        await client.query(
          `INSERT INTO home_featured (business_id, position, chosen_by, chosen_at)
           VALUES ($1, $2, $3, $4)`,
          [id, position, before ? before.chosenBy : operator.id, before?.chosenAt ?? new Date()],
        );
      }
      return { businessIds: next };
    });
  }

  return {
    /** The chosen businesses in their order, also any that left public view since. */
    async list(headers: Headers) {
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true, "read");
        return { operatorId: operator.id, featured: await chosen(client) };
      });
    },

    /** Published businesses by name or place, for the administration to choose from. */
    async search(headers: Headers, query: unknown): Promise<HomeFeaturedCandidate[]> {
      const text = readFeaturedQuery(query);
      if (!text) throw new AccountAccessError(400, "INVALID_REQUEST");
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, session, true, "read");
        const { rows } = await client.query<HomeFeaturedCandidate>(
          `SELECT b.id AS "businessId", b.title, c.name AS category, b.city
             FROM directory_business b
             JOIN auth_user u ON u.id = b.owner_user_id
             LEFT JOIN directory_category c ON c.id = b.category_id
            WHERE ${publicBusinessWhere}
              AND NOT EXISTS (SELECT 1 FROM home_featured f WHERE f.business_id = b.id)
              AND (${foldedSearch("b.title")} ILIKE $1 OR ${foldedSearch("coalesce(b.city, '')")} ILIKE $1)
            ORDER BY b.published_at DESC NULLS LAST, b.id DESC
            LIMIT $2`,
          [searchPattern(text), homeFeaturedSearchLimit],
        );
        return rows;
      });
    },

    async add(headers: Headers, id: unknown) {
      return change(headers, { add: target(id) });
    },
    async remove(headers: Headers, id: unknown) {
      return change(headers, { remove: target(id) });
    },
    async move(headers: Headers, id: unknown, direction: HomeFeaturedMove) {
      return change(headers, { move: target(id), direction });
    },
    /** The whole list in its new order (at most three, none twice). */
    async set(headers: Headers, ids: readonly unknown[]) {
      return change(headers, { set: ids.map(target) });
    },
  };
}

export type HomeFeaturedStore = ReturnType<typeof createHomeFeaturedStore>;

export function getHomeFeaturedStore(): HomeFeaturedStore | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createHomeFeaturedStore(auth, pool) : null;
}

/**
 * The featured businesses for the home page, or null when the database is away. Read on every
 * home render: a business that leaves public view and a viewer's block count at once.
 */
export const readHomeFeatured = cache(
  async (blockViewer: string | null = null): Promise<PublicDirectoryBusiness[] | null> => {
    try {
      const db = shareReads(getDatabase());
      if (!db.configured()) return null;
      return await readPublicHomeFeatured(db, blockViewer);
    } catch {
      return null;
    }
  },
);
