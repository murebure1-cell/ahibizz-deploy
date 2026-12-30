import type { PoolClient } from "pg";
import { businessUuid } from "../../lib/business-today";
import { isPackageId, packageReels } from "../../lib/packages";
import type { ReelAllowance, ReelDay } from "../../lib/reel-allowance";
import {
  type ManagedReel,
  type PublicReel,
  type ReelFeedPage,
  type ReelStatus,
  reelAccountLimit,
  reelBusinessLimit,
  reelLifetimeHours,
  reelMaxBytes,
  reelMaxParts,
  reelPartBytes,
} from "../../lib/reels";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { getAuthDatabasePool, getAuthService } from "../auth/service";
import { type Database, getDatabase } from "../db";
import { publicBusinessWhere } from "../directory/public-rule";
import { shareReads } from "../shared-read";
import { normalizeReelPoster, readReelPart, verifyReelVideo } from "./video";

const notFound = () => new AccountAccessError(404, "REEL_NOT_FOUND");
const invalid = () => new AccountAccessError(400, "REEL_INPUT");
const stateChanged = () => new AccountAccessError(409, "REEL_CHANGED");

/** A published Reel counts as live only inside its 24-hour window, whether or not the sweep has run. */
const live = `r.published_at > clock_timestamp() - interval '${reelLifetimeHours} hours'`;
const visible = `r.status='published' AND ${live} AND ${publicBusinessWhere}
  AND b.owner_user_id=r.submitted_by`;
const publicFields = `r.id, r.business_id AS "businessId", b.title AS "businessTitle",
  b.city, r.title, r.caption, r.duration_ms AS "durationMs", r.has_poster AS "hasPoster",
  r.view_count::double precision AS "views",
  b.latitude::double precision AS latitude, b.longitude::double precision AS longitude,
  to_char(r.published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "publishedAt"`;
export const cardFields = `${publicFields}, (
  SELECT jsonb_build_object('kind',i.kind,'slot',i.slot,'version',i.version,'width',i.width,'height',i.height)
  FROM directory_business_image i WHERE i.business_id=b.id AND i.kind='logo' AND i.slot=0
) AS "businessLogo"`;
const managementFields = `${publicFields}, r.status, r.review_reason AS "reviewReason",
  r.created_at::text AS "createdAt",
  CASE WHEN r.status='published' THEN to_char((r.published_at + interval '${reelLifetimeHours} hours')
    AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END AS "expiresAt"`;
const fromReels = `FROM business_reel r JOIN directory_business b ON b.id=r.business_id`;
export const publicReels = `${fromReels} JOIN auth_user u ON u.id=b.owner_user_id WHERE ${visible}`;

function context() {
  const auth = getAuthService();
  const pool = getAuthDatabasePool();
  if (!auth || !pool) throw new AccountAccessError(503, "REEL_UNAVAILABLE");
  return { access: createAccountAccess(auth), pool };
}

export function visibleToViewer(parameter: "$1" | "$2" | "$4") {
  return `(${parameter}::text IS NULL OR NOT EXISTS (
    SELECT 1 FROM people_block pb WHERE pb.actor_id=${parameter}
      AND pb.target_id=r.submitted_by AND pb.blocked
  ))`;
}
export const publicReelForViewer = `${publicReels} AND r.id=$1 AND ${visibleToViewer("$2")}`;
/** A comment under a Reel the reporter can see ($1 the comment, $2 the reporter). */
export const reportableReelComment = `SELECT 1 FROM business_reel_comment c WHERE c.id=$1
  AND EXISTS (SELECT 1 ${publicReels} AND r.id=c.reel_id AND ${visibleToViewer("$2")})`;
const discoverable = visibleToViewer("$4");
type PublicReadDatabase = Pick<Database, "query">;

/** Public reads use the lazy database facade; they never initialize authentication or SMTP. */
function publicReadDatabase(): PublicReadDatabase | null {
  const database = getDatabase();
  return database.configured() ? database : null;
}

export async function listPublicReels(
  businessId: string | null,
  limit: number,
  offset = 0,
  viewerId: string | null = null,
  database: PublicReadDatabase | null = publicReadDatabase(),
) {
  if (businessId !== null && !businessUuid(businessId)) return [];
  if (!database) return [];
  const { rows } = await database.query(
    `SELECT ${cardFields} ${publicReels}
     AND ($1::uuid IS NULL OR b.id=$1) AND ${discoverable}
     ORDER BY r.published_at DESC,r.id DESC LIMIT $2 OFFSET $3`,
    [businessId, limit, offset, viewerId],
  );
  return rows as PublicReel[];
}

/** The newest reels on the home, shared for a minute (shared-read.ts). */
export function listHomeReels(limit: number, viewerId: string | null) {
  const database = publicReadDatabase();
  return listPublicReels(null, limit, 0, viewerId, database && shareReads(database));
}

export async function readPublicReel(
  id: string,
  viewerId: string | null = null,
  database: PublicReadDatabase | null = publicReadDatabase(),
) {
  if (!businessUuid(id)) return null;
  if (!database) return null;
  const { rows } = await database.query(`SELECT ${cardFields} ${publicReelForViewer}`, [
    id,
    viewerId,
  ]);
  return (rows[0] as PublicReel | undefined) ?? null;
}

/**
 * A Reel that was public and ran out its 24 hours, so a saved link or notification can say so
 * instead of "not found". Withdrawn, rejected and removed Reels stay hidden.
 */
export async function readEndedReel(
  id: string,
  viewerId: string | null = null,
  database: PublicReadDatabase | null = publicReadDatabase(),
): Promise<{ businessId: string; businessTitle: string } | null> {
  if (!businessUuid(id) || !database) return null;
  const { rows } = await database.query(
    `SELECT r.business_id AS "businessId", b.title AS "businessTitle" ${fromReels}
       JOIN auth_user u ON u.id=b.owner_user_id
     WHERE r.id=$1 AND r.published_at IS NOT NULL
       AND (r.status='expired' OR (r.status='published' AND NOT (${live})))
       AND b.deleted_at IS NULL AND b.status='published' AND b.owner_user_id=r.submitted_by
       AND u.approval='approved' AND u."emailVerified" AND u.role IN ('member','owner')
       AND ${visibleToViewer("$2")}`,
    [id, viewerId],
  );
  return (rows[0] as { businessId: string; businessTitle: string } | undefined) ?? null;
}

/** View the selected clip first, then older clips, followed by remaining newer clips once. */
export async function readReelFeed(
  cursor: string,
  businessId: string | null,
  viewerId: string | null,
  origin = cursor,
  database: PublicReadDatabase | null = publicReadDatabase(),
): Promise<ReelFeedPage> {
  const pageSize = 6;
  if (!businessUuid(cursor) || !businessUuid(origin) || (businessId && !businessUuid(businessId)))
    throw notFound();
  if (!database) throw new AccountAccessError(503, "REEL_UNAVAILABLE");
  // An already displayed anchor can be withdrawn without making the rest of the feed unavailable.
  // The branches each use the published tuple index and return only a bounded number of rows.
  const { rows } = await database.query(
    `WITH anchors AS (
       SELECT c.id AS cursor_id,c.published_at AS cursor_at,o.id AS origin_id,o.published_at AS origin_at
       FROM business_reel c JOIN business_reel o ON o.id=$3
       WHERE c.id=$2 AND c.published_at IS NOT NULL AND o.published_at IS NOT NULL
         AND ($1::uuid IS NULL OR (c.business_id=$1 AND o.business_id=$1))
     )
     SELECT page.* FROM anchors CROSS JOIN LATERAL (
       (SELECT ${cardFields},0 AS phase,r.published_at AS "orderedAt" ${publicReels}
        AND ($1::uuid IS NULL OR b.id=$1) AND ${discoverable}
        AND (cursor_at,cursor_id)<=(origin_at,origin_id)
        AND (r.published_at,r.id)<(cursor_at,cursor_id)
        ORDER BY r.published_at DESC,r.id DESC LIMIT $5)
       UNION ALL
       (SELECT ${cardFields},1 AS phase,r.published_at AS "orderedAt" ${publicReels}
        AND ($1::uuid IS NULL OR b.id=$1) AND ${discoverable}
        AND (r.published_at,r.id)>(origin_at,origin_id)
        AND ((cursor_at,cursor_id)<=(origin_at,origin_id) OR (r.published_at,r.id)<(cursor_at,cursor_id))
        ORDER BY r.published_at DESC,r.id DESC LIMIT $5)
     ) page ORDER BY phase,"orderedAt" DESC,id DESC LIMIT $5`,
    [businessId, cursor, origin, viewerId, pageSize + 1],
  );
  const items = (rows as (PublicReel & { phase: number; orderedAt: Date })[])
    .slice(0, pageSize)
    .map(({ phase, orderedAt, ...item }) => item);
  return { items, next: rows.length > pageSize ? (items.at(-1)?.id ?? null) : null };
}

type BusinessChoice = { id: string; title: string };
/**
 * The account's reels in the current package period. Every reel started counts except one the
 * moderators returned, an upload abandoned for a day, and an upload deleted before its video ever
 * passed (a video the server refused); deleting a reel that was sent does not give the slot back.
 * The week runs Monday to Sunday on the clock of Sarajevo, as drawn.
 */
export async function readReelAllowance(
  client: Pick<PoolClient, "query">,
  actorId: string,
): Promise<ReelAllowance> {
  const row = (
    await client.query<{ package: string; free: boolean; today: number; days: number[] }>(
      `WITH here AS (SELECT (clock_timestamp() AT TIME ZONE 'Europe/Sarajevo') AS now),
            mine AS (
              SELECT (r.created_at AT TIME ZONE 'Europe/Sarajevo') AS at FROM business_reel r
              WHERE r.submitted_by=$1 AND r.status<>'rejected'
                AND (r.status<>'uploading' OR r.created_at>clock_timestamp()-interval '24 hours')
                -- An upload whose video never passed (deleted before review) gives its slot back.
                AND NOT (r.status='withdrawn' AND r.duration_ms IS NULL)
                AND (r.created_at AT TIME ZONE 'Europe/Sarajevo') >= (SELECT date_trunc('week', now) FROM here))
       SELECT COALESCE((SELECT package FROM account_package WHERE user_id=$1),'basic') AS package,
         COALESCE((SELECT u.role='owner' OR u.founder FROM auth_user u WHERE u.id=$1),false) AS free,
         (extract(isodow FROM (SELECT now FROM here))::int - 1) AS today,
         COALESCE((SELECT array_agg(DISTINCT extract(isodow FROM at)::int - 1) FROM mine), '{}') AS days,
         (SELECT count(*)::int FROM mine) AS week_count,
         (SELECT count(*)::int FROM mine WHERE at >= (SELECT date_trunc('day', now) FROM here)) AS day_count`,
      [actorId],
    )
  ).rows[0] as
    | {
        package: string;
        free: boolean;
        today: number;
        days: number[];
        week_count: number;
        day_count: number;
      }
    | undefined;
  if (!row || !isPackageId(row.package)) throw new AccountAccessError(503, "REEL_UNAVAILABLE");
  const rule = packageReels(row.package);
  const week = Array.from(
    { length: 7 },
    (_, day): ReelDay =>
      row.days.includes(day)
        ? "done"
        : day === row.today
          ? "today"
          : day < row.today
            ? "past"
            : "next",
  );
  return {
    package: row.package,
    period: rule.per,
    limit: row.free ? null : rule.count,
    used: rule.per === "day" ? row.day_count : row.week_count,
    week,
  };
}

export async function manageReels(headers: Headers, admin: boolean, offset = 0) {
  const { access, pool } = context();
  const session = await access.session(headers);
  return accountTransaction(pool, async (client) => {
    const actor = await access.authority(client, session, admin, "read");
    const { rows: reels } = await client.query<ManagedReel>(
      admin
        ? `SELECT ${managementFields} ${fromReels} WHERE r.status='pending' AND b.deleted_at IS NULL
           ORDER BY r.created_at,r.id LIMIT 31 OFFSET $1`
        : `SELECT ${managementFields} ${fromReels} WHERE b.deleted_at IS NULL
           AND r.submitted_by=$1 AND b.owner_user_id=$1 AND r.status <> 'withdrawn'
           AND (r.status <> 'uploading' OR r.created_at > clock_timestamp()-interval '24 hours')
           ORDER BY r.created_at DESC,r.id DESC LIMIT 31 OFFSET $2`,
      admin ? [offset] : [actor.id, offset],
    );
    // Moderators also see every Reel that is live right now, so a single one can be taken down.
    const liveReels = admin
      ? (
          await client.query<ManagedReel>(
            `SELECT ${managementFields} ${fromReels} WHERE r.status='published' AND ${live}
             ORDER BY r.published_at DESC,r.id DESC LIMIT 60`,
          )
        ).rows
      : [];
    const businesses = admin
      ? []
      : (
          await client.query<BusinessChoice>(
            `SELECT b.id,b.title FROM directory_business b
             WHERE b.owner_user_id=$1 AND b.deleted_at IS NULL AND b.status='published'
               ORDER BY lower(b.title),b.id LIMIT 200`,
            [actor.id],
          )
        ).rows;
    return {
      accountId: actor.id,
      allowance: admin ? null : await readReelAllowance(client, actor.id),
      reels: reels.slice(0, 30),
      hasMore: reels.length > 30,
      live: liveReels,
      businesses,
    };
  });
}

type ReelRow = {
  business_id: string;
  source_size: number;
  status: ReelStatus;
  has_poster: boolean;
  upload_active: boolean;
  title: string;
  caption: string;
};

function ownUpload(client: PoolClient, id: string, actorId: string, lock: boolean) {
  return client.query<ReelRow>(
    `SELECT r.business_id,r.source_size,r.status,r.has_poster,r.title,r.caption,
       r.created_at>clock_timestamp()-interval '24 hours' AS upload_active
     ${fromReels} WHERE r.id=$1 AND r.submitted_by=$2 AND b.owner_user_id=$2
       AND b.deleted_at IS NULL AND b.status='published'
       ${lock ? "FOR UPDATE OF b,r" : "FOR SHARE OF b,r"}`,
    [id, actorId],
  );
}

function editText(value: unknown, maximum: number, required: boolean): string {
  if (typeof value !== "string") throw invalid();
  const clean = value.replaceAll("\r\n", "\n").replaceAll("\r", "\n").trim().normalize("NFC");
  if (
    clean.length > maximum ||
    (required && !clean) ||
    clean.split("\n").some((line) => /[\p{Cc}\p{Cf}]/u.test(line))
  )
    throw invalid();
  return clean;
}

function sameKeys(input: Record<string, unknown>, keys: string[]) {
  return (
    Object.keys(input).length === keys.length && keys.every((key) => Object.hasOwn(input, key))
  );
}

type ReelCommand =
  | {
      action: "create";
      businessId: string;
      title: string;
      caption: string;
      bytes: number;
      poster: boolean;
    }
  | { action: "submit" }
  | { action: "withdraw"; expected: ReelStatus }
  | { action: "approve" }
  | { action: "reject"; reason: string }
  | { action: "remove"; reason: string };

/** Commands only a platform moderator may send, on the moderation route. */
export function isModerationCommand(input: ReelCommand) {
  return input.action === "approve" || input.action === "reject" || input.action === "remove";
}

export function parseReelCommand(value: unknown): ReelCommand {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
  const input = value as Record<string, unknown>;
  if (
    input.action === "create" &&
    sameKeys(input, ["action", "businessId", "title", "caption", "bytes", "poster"]) &&
    businessUuid(input.businessId) &&
    typeof input.bytes === "number" &&
    Number.isInteger(input.bytes) &&
    input.bytes >= 32 &&
    input.bytes <= reelMaxBytes &&
    typeof input.poster === "boolean"
  ) {
    const title = editText(input.title, 100, true);
    if (title.includes("\n")) throw invalid();
    return {
      action: "create",
      businessId: input.businessId.toLowerCase(),
      title,
      caption: editText(input.caption, 600, false),
      bytes: input.bytes,
      poster: input.poster,
    };
  }
  if ((input.action === "submit" || input.action === "approve") && sameKeys(input, ["action"]))
    return { action: input.action };
  if (input.action === "withdraw" && sameKeys(input, ["action", "expected"])) {
    const expected = input.expected;
    if (
      expected === "uploading" ||
      expected === "pending" ||
      expected === "published" ||
      expected === "rejected" ||
      expected === "expired"
    )
      return { action: "withdraw", expected };
  }
  if (
    (input.action === "reject" || input.action === "remove") &&
    sameKeys(input, ["action", "reason"])
  )
    return { action: input.action, reason: editText(input.reason, 600, true) };
  throw invalid();
}

async function beginUpload(
  client: PoolClient,
  actorId: string,
  id: string,
  input: Extract<ReelCommand, { action: "create" }>,
) {
  const business = await client.query(
    `SELECT 1 FROM directory_business b WHERE id=$1 AND owner_user_id=$2 AND deleted_at IS NULL
       AND status='published' FOR UPDATE`,
    [input.businessId, actorId],
  );
  if (!business.rowCount) throw notFound();
  await client.query(
    `DELETE FROM business_reel WHERE submitted_by=$1 AND id IN (
       SELECT id FROM business_reel WHERE submitted_by=$1 AND status='uploading'
       AND created_at<=clock_timestamp()-interval '24 hours' ORDER BY created_at LIMIT 16)`,
    [actorId],
  );
  const prior = (await ownUpload(client, id, actorId, true)).rows[0];
  if (prior) {
    if (
      prior.business_id !== input.businessId ||
      prior.source_size !== input.bytes ||
      prior.title !== input.title ||
      prior.caption !== input.caption ||
      prior.has_poster !== input.poster
    )
      throw stateChanged();
    if (prior.status !== "uploading" && prior.status !== "pending" && prior.status !== "published")
      throw stateChanged();
    return prior.status;
  }
  const limits = (
    await client.query<{ overall: number; listing: number; recent: number; free: boolean }>(
      `SELECT count(*) FILTER (WHERE b.owner_user_id=$1 AND b.deleted_at IS NULL AND (r.status IN ('uploading','pending') OR (r.status='published' AND ${live})))::int AS overall,
        count(*) FILTER (WHERE r.business_id=$2 AND (r.status IN ('uploading','pending') OR (r.status='published' AND ${live})))::int AS listing,
        count(*) FILTER (WHERE r.created_at>clock_timestamp()-interval '24 hours')::int AS recent,
        COALESCE((SELECT u.role='owner' OR u.founder FROM auth_user u WHERE u.id=$1),false) AS free
       ${fromReels} WHERE r.submitted_by=$1`,
      [actorId, input.businessId],
    )
  ).rows[0];
  if (!limits) throw new AccountAccessError(409, "REEL_LIMIT");
  // The package decides how many reels an account publishes in a week or a day.
  const allowance = await readReelAllowance(client, actorId);
  if (allowance.limit !== null && allowance.used >= allowance.limit)
    throw new AccountAccessError(409, "REEL_PACKAGE_LIMIT");
  // The founder and the administration publish as many reels as they want, any day.
  if (!limits.free) {
    if (limits.overall >= reelAccountLimit || limits.listing >= reelBusinessLimit)
      throw new AccountAccessError(409, "REEL_LIMIT");
    if (limits.recent >= 24) throw new AccountAccessError(429, "REEL_DAILY_LIMIT");
  }
  const inserted = await client.query(
    `INSERT INTO business_reel (id,business_id,submitted_by,title,caption,source_size,has_poster)
       VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
    [id, input.businessId, actorId, input.title, input.caption, input.bytes, input.poster],
  );
  if (!inserted.rowCount) throw stateChanged();
  return "uploading" as const;
}

let validationSlots = 0;
async function submitUpload(client: PoolClient, actorId: string, id: string) {
  const reel = (await ownUpload(client, id, actorId, true)).rows[0];
  if (!reel) throw notFound();
  if (reel.status === "pending" || reel.status === "published") return reel.status;
  if (reel.status !== "uploading" || !reel.upload_active) throw stateChanged();
  if (validationSlots >= 3) throw new AccountAccessError(503, "REEL_BUSY");
  validationSlots++;
  try {
    const parts = await client.query<{ part_index: number; bytes: Buffer }>(
      "SELECT part_index,bytes FROM business_reel_part WHERE reel_id=$1 ORDER BY part_index",
      [id],
    );
    const poster = parts.rows[0]?.part_index === -1;
    const video = poster ? parts.rows.slice(1) : parts.rows;
    const count = Math.ceil(reel.source_size / reelPartBytes);
    if (
      poster !== reel.has_poster ||
      video.length !== count ||
      video.some(
        ({ part_index, bytes }, index) =>
          part_index !== index || bytes.length !== expectedReelPart(reel.source_size, index),
      )
    )
      throw new AccountAccessError(409, "REEL_INCOMPLETE");
    const combined = Buffer.concat(
      video.map((p) => p.bytes),
      reel.source_size,
    );
    const { durationMs, metadataParts } = verifyReelVideo(combined);
    for (const index of metadataParts) {
      const offset = index * reelPartBytes;
      await client.query(
        "UPDATE business_reel_part SET bytes=$3 WHERE reel_id=$1 AND part_index=$2",
        [id, index, combined.subarray(offset, offset + reelPartBytes)],
      );
    }
    await client.query("UPDATE business_reel SET status='pending', duration_ms=$2 WHERE id=$1", [
      id,
      durationMs,
    ]);
    return "pending" as const;
  } finally {
    validationSlots--;
  }
}

async function withdrawUpload(
  client: PoolClient,
  id: string,
  actorId: string,
  expected: ReelStatus,
) {
  const row = (
    await client.query<{ status: ReelStatus }>(
      `SELECT r.status ${fromReels} WHERE r.id=$1 AND r.submitted_by=$2
       AND b.owner_user_id=$2 AND b.deleted_at IS NULL FOR UPDATE OF b,r`,
      [id, actorId],
    )
  ).rows[0];
  if (!row) throw notFound();
  if (row.status !== "withdrawn") {
    if (row.status !== expected) throw stateChanged();
    await client.query("UPDATE business_reel SET status='withdrawn' WHERE id=$1", [id]);
    await client.query("DELETE FROM business_reel_part WHERE reel_id=$1", [id]);
  }
  return "withdrawn" as const;
}

async function reviewReel(
  client: PoolClient,
  id: string,
  actorId: string,
  input: Extract<ReelCommand, { action: "approve" | "reject" }>,
) {
  const { rows } = await client.query<{
    status: ReelStatus;
    eligible: boolean;
    submitted_by: string;
  }>(
    `SELECT r.status,r.submitted_by,
      (b.status='published' AND b.deleted_at IS NULL AND b.owner_user_id=r.submitted_by
      AND u.approval='approved' AND u."emailVerified" AND u.role IN ('member','owner')) AS eligible
      ${fromReels} JOIN auth_user u ON u.id=b.owner_user_id WHERE r.id=$1 FOR UPDATE OF b,r`,
    [id],
  );
  const row = rows[0];
  if (!row) throw notFound();
  const status = input.action === "approve" ? "published" : "rejected";
  if (row.status === status) return status;
  if (row.status !== "pending") throw stateChanged();
  if (status === "published") {
    if (!row.eligible) throw new AccountAccessError(409, "REEL_BUSINESS_HIDDEN");
  }
  await client.query(
    `UPDATE business_reel SET status=$2,reviewed_by=$3,reviewed_at=clock_timestamp(),
      review_reason=$4,published_at=CASE WHEN $2='published' THEN clock_timestamp() END WHERE id=$1`,
    [id, status, actorId, input.action === "reject" ? input.reason : null],
  );
  if (status === "rejected")
    await client.query("DELETE FROM business_reel_part WHERE reel_id=$1", [id]);
  return status;
}

/** A moderator takes down one published Reel; its video and poster are deleted at once. */
export async function removePublishedReel(
  client: Pick<PoolClient, "query">,
  id: string,
  actorId: string,
  reason: string,
) {
  const row = (
    await client.query<{ status: ReelStatus }>(
      "SELECT status FROM business_reel WHERE id=$1 FOR UPDATE",
      [id],
    )
  ).rows[0];
  if (!row) throw notFound();
  if (row.status === "removed") return "removed" as const;
  if (row.status !== "published") throw stateChanged();
  await client.query(
    `UPDATE business_reel SET status='removed',has_poster=false,reviewed_by=$2,
       reviewed_at=clock_timestamp(),review_reason=$3 WHERE id=$1`,
    [id, actorId, reason],
  );
  await client.query("DELETE FROM business_reel_part WHERE reel_id=$1", [id]);
  return "removed" as const;
}

/**
 * Server sweep, independent of anyone opening the app: Reels published more than 24 hours ago become
 * 'expired' and lose their video and poster; uploads abandoned for 24 hours are deleted. Bounded per run.
 */
export async function expireReels(database: Pick<Database, "query">, batch = 200) {
  const { rows } = await database.query(
    `WITH due AS (
       SELECT id FROM business_reel WHERE status='published'
         AND published_at <= clock_timestamp() - interval '${reelLifetimeHours} hours'
       ORDER BY published_at,id LIMIT $1 FOR UPDATE SKIP LOCKED
     ), expired AS (
       UPDATE business_reel r SET status='expired',has_poster=false FROM due WHERE r.id=due.id
       RETURNING r.id
     ), media AS (
       DELETE FROM business_reel_part p USING expired e WHERE p.reel_id=e.id RETURNING 1
     ), stale AS (
       SELECT id FROM business_reel WHERE status='uploading'
         AND created_at <= clock_timestamp() - interval '24 hours'
       ORDER BY created_at,id LIMIT $1 FOR UPDATE SKIP LOCKED
     ), abandoned AS (
       DELETE FROM business_reel r USING stale WHERE r.id=stale.id RETURNING 1
     )
     SELECT (SELECT count(*) FROM expired)::int AS expired,
       (SELECT count(*) FROM media)::int AS parts,
       (SELECT count(*) FROM abandoned)::int AS abandoned`,
    [batch],
  );
  return rows[0] as { expired: number; parts: number; abandoned: number };
}

export async function applyReelCommand(headers: Headers, id: string, input: ReelCommand) {
  if (!businessUuid(id)) throw notFound();
  if (!headers.get("x-ahibizz-account-id"))
    throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
  const { access, pool } = context();
  const session = await access.session(headers);
  return accountTransaction(pool, async (client) => {
    const actor = await access.authority(client, session, isModerationCommand(input));
    switch (input.action) {
      case "remove":
        return removePublishedReel(client, id, actor.id, input.reason);
      case "create":
        return beginUpload(client, actor.id, id, input);
      case "submit":
        return submitUpload(client, actor.id, id);
      case "withdraw":
        return withdrawUpload(client, id, actor.id, input.expected);
      case "approve":
      case "reject":
        return reviewReel(client, id, actor.id, input);
    }
  });
}

function expectedReelPart(total: number, index: number): number {
  return Math.min(reelPartBytes, total - reelPartBytes * index);
}

export async function uploadReelPart(request: Request, id: string, index: number) {
  if (!businessUuid(id) || !Number.isInteger(index) || index < -1 || index >= reelMaxParts)
    throw notFound();
  if (!request.headers.get("x-ahibizz-account-id"))
    throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
  const { access, pool } = context();
  const session = await access.session(request.headers);
  const check = async (client: PoolClient, lock: boolean) => {
    const actor = await access.authority(client, session, false, lock ? "write" : "read");
    const row = (await ownUpload(client, id, actor.id, lock)).rows[0];
    if (!row) throw notFound();
    if (row.status !== "uploading" || !row.upload_active) throw stateChanged();
    return row;
  };
  const reel = await accountTransaction(pool, (client) => check(client, false));
  const length = index === -1 ? null : expectedReelPart(reel.source_size, index);
  if ((index === -1 && !reel.has_poster) || (length !== null && length <= 0)) throw invalid();
  const content = await readReelPart(request, length);
  const bytes = index === -1 ? await normalizeReelPoster(content) : content;
  await accountTransaction(pool, async (client) => {
    await check(client, true);
    const prior = (
      await client.query<{ matches: boolean }>(
        "SELECT bytes=$3 AS matches FROM business_reel_part WHERE reel_id=$1 AND part_index=$2",
        [id, index, bytes],
      )
    ).rows[0];
    if (prior) {
      if (!prior.matches) throw stateChanged();
      return;
    }
    await client.query(
      "INSERT INTO business_reel_part (reel_id,part_index,bytes) VALUES ($1,$2,$3)",
      [id, index, bytes],
    );
  });
}

type Query = PublicReadDatabase;
export type MediaRow = { size: number };
export async function reelMediaAccess(
  headers: Headers,
  id: string,
  kind: "video" | "poster",
  preview: boolean,
  database: PublicReadDatabase | null = preview ? null : publicReadDatabase(),
) {
  if (!businessUuid(id)) throw notFound();
  const privateContext = preview ? context() : null;
  const subject = privateContext && (await privateContext.access.session(headers));
  const withAccess = async <T>(
    query: (client: Query, actor: { id: string; role: string } | null) => Promise<T>,
  ) => {
    if (!privateContext) {
      if (!database) throw new AccountAccessError(503, "REEL_UNAVAILABLE");
      return query(database, null);
    }
    if (!subject) throw new AccountAccessError(401, "AUTHENTICATION_REQUIRED");
    return accountTransaction(privateContext.pool, async (client) => {
      const actor = await privateContext.access.authority(client, subject, false, "read");
      return query(client, actor);
    });
  };
  const allowed = (actor: { id: string; role: string } | null) =>
    actor
      ? {
          from: `${fromReels} WHERE r.id=$1 AND b.deleted_at IS NULL
            AND (r.status='pending' OR (r.status='published' AND ${live})) AND
            ($2='owner' OR (r.submitted_by=$3 AND b.owner_user_id=$3))`,
          values: [id, actor.role, actor.id],
        }
      : { from: `${publicReels} AND r.id=$1`, values: [id] };
  const meta = await withAccess(async (client, actor) => {
    const scope = allowed(actor);
    const size =
      kind === "video"
        ? "r.source_size"
        : `(SELECT octet_length(bytes) FROM business_reel_part WHERE reel_id=r.id AND part_index=-1)`;
    const record = (await client.query(`SELECT ${size} AS size ${scope.from}`, scope.values))
      .rows[0] as MediaRow | undefined;
    if (!record?.size) throw notFound();
    return record;
  });
  return {
    size: meta.size,
    slice(index: number, offset: number, amount: number) {
      return withAccess(async (client, actor) => {
        const scope = allowed(actor);
        const n = scope.values.length;
        const { rows } = await client.query(
          `SELECT substring(p.bytes FROM $${n + 2}::int FOR $${n + 3}::int) AS bytes
           FROM business_reel_part p WHERE p.reel_id=(SELECT r.id ${scope.from})
              AND p.part_index=$${n + 1}::int`,
          [...scope.values, index, offset + 1, amount],
        );
        const part = rows[0] as { bytes: Buffer } | undefined;
        if (!part || part.bytes.length !== amount) throw notFound();
        return new Uint8Array(part.bytes);
      });
    },
  };
}

/**
 * The newest business of an owner that has a live Reel, for the story ring on the owner's
 * personal profile (owner's wish of 2026-11-27). Null when none, or when the viewer blocked them.
 */
export async function readOwnerStoryBusiness(
  ownerId: string,
  viewerId: string | null = null,
  database: PublicReadDatabase | null = publicReadDatabase(),
): Promise<string | null> {
  if (!database || !/^[A-Za-z0-9_-]{1,128}$/.test(ownerId)) return null;
  const { rows } = await database.query(
    `SELECT b.id ${publicReels} AND b.owner_user_id=$1 AND ${visibleToViewer("$2")}
     ORDER BY r.published_at DESC, r.id DESC LIMIT 1`,
    [ownerId, viewerId],
  );
  return (rows[0] as { id: string } | undefined)?.id ?? null;
}
