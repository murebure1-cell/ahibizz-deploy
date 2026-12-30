import { type Database, getDatabase } from "../db";
import { shareReads } from "../shared-read";
import { publicBusinessWhere } from "./public-rule";
import { type DirectoryReadDatabase, inCity } from "./read-service";

/** Published businesses on the wide home: all of them and per main category. */
export type HomeCounts = { total: number; byCategory: Map<string, number> };

type CountOptions = { place?: string; blockViewer?: string | null };

/**
 * One grouped count with the same public conditions, place filter and block rule as the home
 * rows, so a tile never promises more businesses than the search then shows.
 */
export async function readHomeCounts(
  database: DirectoryReadDatabase,
  { place = "", blockViewer = null }: CountOptions = {},
): Promise<HomeCounts> {
  const values: unknown[] = [];
  const filters = [publicBusinessWhere];
  if (place) filters.push(inCity("b.city", place, values));
  if (blockViewer)
    filters.push(
      `NOT EXISTS (SELECT 1 FROM people_block pb WHERE pb.actor_id=$${values.push(blockViewer)} AND pb.target_id=b.owner_user_id AND pb.blocked)`,
    );
  const result = await database.query(
    `SELECT b.category_id AS "categoryId", count(*)::int AS "count"
       FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
      WHERE ${filters.join(" AND ")}
      GROUP BY b.category_id`,
    values,
  );
  const byCategory = new Map<string, number>();
  let total = 0;
  for (const row of result.rows) {
    const count = Number(row.count);
    if (!Number.isInteger(count) || count < 1) continue;
    total += count;
    if (typeof row.categoryId === "string") byCategory.set(row.categoryId, count);
  }
  return { total, byCategory };
}

/** The home's counts, or null when the database is not configured or the read fails. */
export async function homeCounts(
  options: CountOptions = {},
  database: Pick<Database, "configured" | "query"> = shareReads(getDatabase()),
): Promise<HomeCounts | null> {
  try {
    if (!database.configured()) return null;
    return await readHomeCounts(database, options);
  } catch {
    return null;
  }
}
