import type { Database } from "./db";
import type { DrawnPage } from "./shared-home";

/** How long a public read is shared. A second copy of the server can lag by at most this much. */
export const sharedReadFor = 60_000;
const mostReads = 300;

type Rows = { rows: Record<string, unknown>[] };
type Kept = { at: number; read: Promise<Rows> };
type KeptPage = { at: number; page: Promise<DrawnPage | null> };
type Runtime = typeof globalThis & {
  __ahiSharedReads?: Map<string, Kept>;
  __ahiSharedPages?: Map<string, KeptPage>;
  __ahiFailedReads?: number;
};
// The pages and the API are separate bundles in one process: they share this.
const runtime = globalThis as Runtime;
runtime.__ahiSharedReads ??= new Map();
const kept = runtime.__ahiSharedReads;
runtime.__ahiSharedPages ??= new Map();
/** The guests' home, drawn (shared-home.ts); forgotten together with the reads. */
export const sharedPages = runtime.__ahiSharedPages;
/** How many shared reads have failed since the start. */
export const failedSharedReads = () => runtime.__ahiFailedReads ?? 0;

/** What public lists, profiles and counts are built from; views, likes and messages are not. */
const publicTables =
  /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:ONLY\s+)?"?(?:directory_business(?:_details|_image)?|directory_category|business_review(?:_reply|_photo)?|business_reel|business_badge(?:_revocation)?|promotion_order|home_featured|account_package|account_suspension|auth_user|people_block|booking_settings|booking_service|home_banner|content_text|platform_settings)\b/i;

export const changesPublicReads = (sql: string) => publicTables.test(sql);
export const forgetSharedReads = () => {
  kept.clear();
  sharedPages.clear();
};

/**
 * The public database reads, each run once a minute however many people ask: the same statement
 * with the same values shares one answer, also while it is still being read. Any change of a
 * public table forgets them all (watchPool, system-log.ts). The rows are shared: never change them.
 */
export function shareReads<T extends Pick<Database, "query">>(database: T): T {
  return {
    ...database,
    query(text: string, values: unknown[] = []) {
      // A person's own position is not kept, and hardly anyone would share the answer.
      if (text.includes("ASIN(")) return database.query(text, values);
      const key = JSON.stringify([text, values]);
      const now = Date.now();
      const found = kept.get(key);
      if (found && now - found.at < sharedReadFor) return found.read;
      const next: Kept = { at: now, read: database.query(text, values) };
      kept.delete(key);
      kept.set(key, next);
      if (kept.size > mostReads) kept.delete(kept.keys().next().value as string);
      next.read.catch(() => {
        runtime.__ahiFailedReads = failedSharedReads() + 1;
        if (kept.get(key) === next) kept.delete(key);
      });
      return next.read;
    },
  };
}
