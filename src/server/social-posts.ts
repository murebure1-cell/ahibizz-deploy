import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import sharp from "sharp";
import { type BusinessMediaKind, businessMediaUrl } from "../lib/business-media";
import { type SocialPost, socialPostLimit } from "../lib/social-posts";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";
import { galleryRank } from "./business-media/proposals";

/**
 * Posts for AhiBizz's own Facebook and Instagram (migration 0087). A post is prepared lazily,
 * when its owner or the administration opens the screen: Startup's one on the 1st of the month,
 * Business's four on the 1st, 8th, 15th and 22nd, each for one published business of the
 * account in turn. Months that passed unopened are not made up.
 */
type Query = Pick<PoolClient, "query">;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function tag(value: string | null): string | null {
  const text = (value ?? "")
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
  return text ? `#${text}` : null;
}

/** The text AhiBizz proposes: name and city, the description's first sentence, the address. */
export function postBody(business: {
  title: string;
  city: string | null;
  description: string | null;
  category: string | null;
}): string {
  const first = (business.description ?? "").replace(/\s+/g, " ").trim();
  const sentence = (/^.*?[.!?](?=\s|$)/.exec(first)?.[0] ?? first).slice(0, 220).trim();
  const tags = ["#ahibizz", tag(business.category), tag(business.city)].filter(Boolean);
  return [
    business.city ? `${business.title} · ${business.city}` : business.title,
    sentence,
    "Pronađi na AhiBizzu: ahibizz.com",
    [...new Set(tags)].join(" "),
  ]
    .filter(Boolean)
    .join("\n")
    .slice(0, 1000);
}

/** Prepares what is due this month, for one account or (accountId null) for all. */
export async function prepareDuePosts(
  client: Query,
  now: Date,
  accountId: string | null,
): Promise<void> {
  const { rows } = await client.query<{
    account_id: string;
    period: string;
    slot: number;
    business_id: string;
    title: string;
    city: string | null;
    description: string | null;
    category: string | null;
  }>(
    `WITH clock AS (SELECT ($1::timestamptz AT TIME ZONE 'Europe/Sarajevo') AS local),
     due AS (
       SELECT u.id AS account_id, to_char(clock.local, 'YYYY-MM') AS period, s.slot
         FROM auth_user u JOIN account_package p ON p.user_id = u.id CROSS JOIN clock
         CROSS JOIN LATERAL generate_series(1,
           CASE p.package WHEN 'business' THEN 4 WHEN 'startup' THEN 1 ELSE 0 END) AS s(slot)
        WHERE u.role = 'member' AND u.approval = 'approved' AND u.erased_at IS NULL
          AND ($2::text IS NULL OR u.id = $2)
          AND extract(day FROM clock.local) >= (s.slot - 1) * 7 + 1
          AND NOT EXISTS (SELECT 1 FROM social_post x
                           WHERE x.account_id = u.id AND x.period = to_char(clock.local, 'YYYY-MM')
                             AND x.slot = s.slot)
     )
     SELECT d.account_id, d.period, d.slot, b.id AS business_id, b.title, b.city, b.description,
            c.name AS category
       FROM due d
       CROSS JOIN LATERAL (
         SELECT o.* FROM (
           SELECT b.*, row_number() OVER (ORDER BY b.created_at, b.id) - 1 AS n,
                  count(*) OVER () AS total
             FROM directory_business b
            WHERE b.owner_user_id = d.account_id AND b.status = 'published'
              AND b.deleted_at IS NULL AND b.suspended_at IS NULL
         ) o WHERE o.n = (d.slot - 1) % o.total
       ) b
       LEFT JOIN directory_category c ON c.id = COALESCE(b.subcategory_id, b.category_id)`,
    [now, accountId],
  );
  for (const row of rows)
    await client.query(
      `INSERT INTO social_post (id, account_id, business_id, period, slot, body)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (account_id, period, slot) DO NOTHING`,
      [randomUUID(), row.account_id, row.business_id, row.period, row.slot, postBody(row)],
    );
}

type Row = {
  id: string;
  business_id: string;
  business: string;
  body: string;
  status: SocialPost["status"];
  link: string | null;
  created_at: Date;
  published_at: Date | null;
  owner: string;
  image_kind: BusinessMediaKind | null;
  image_slot: number | null;
  image_version: number | null;
};
const columns = `p.id, p.business_id, b.title AS business, p.body, p.status, p.link, p.created_at,
  p.published_at, u.name AS owner, i.kind AS image_kind, i.slot AS image_slot,
  i.version AS image_version
  FROM social_post p JOIN directory_business b ON b.id = p.business_id
  JOIN auth_user u ON u.id = p.account_id
  LEFT JOIN LATERAL (
    SELECT kind, slot, version FROM directory_business_image
     WHERE business_id = p.business_id AND b.status = 'published'
     ORDER BY CASE kind WHEN 'cover' THEN 0 WHEN 'gallery' THEN 1 ELSE 2 END,
       ${galleryRank("b.gallery_order", "slot")} LIMIT 1
  ) i ON true`;

function shown(row: Row): SocialPost {
  return {
    id: row.id,
    businessId: row.business_id,
    business: row.business,
    owner: row.owner,
    body: row.body,
    status: row.status,
    link: row.link,
    createdAt: row.created_at.toISOString(),
    publishedAt: row.published_at?.toISOString() ?? null,
    image:
      row.image_kind && row.image_slot !== null && row.image_version !== null
        ? businessMediaUrl(row.business_id, {
            kind: row.image_kind,
            slot: row.image_slot,
            version: row.image_version,
            width: 0,
            height: 0,
          })
        : null,
  };
}

function postId(value: unknown): string {
  if (typeof value !== "string" || !uuidPattern.test(value))
    throw new AccountAccessError(400, "INVALID_POST");
  return value.toLowerCase();
}

/** The owner's text: trimmed, 1 to 1000 characters, no control characters but line breaks. */
export function postText(value: unknown): string {
  if (typeof value !== "string") throw new AccountAccessError(400, "INVALID_POST");
  const text = value.replace(/\r\n/g, "\n").trim();
  if (!text || text.length > 1000 || /[\p{Cc}\p{Cf}]/u.test(text.replace(/\n/g, "")))
    throw new AccountAccessError(400, "INVALID_POST");
  return text;
}

export function createSocialPosts(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  return {
    /** The owner's posts, newest first, and how many a month the package gives. */
    async own(headers: Headers, now = new Date()) {
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const user = await access.authority(client, session, false, "read");
        await prepareDuePosts(client, now, user.id);
        const held = await client.query<{ package: string }>(
          "SELECT package FROM account_package WHERE user_id = $1",
          [user.id],
        );
        const { rows } = await client.query<Row>(
          `SELECT ${columns} WHERE p.account_id = $1 ORDER BY p.created_at DESC, p.slot DESC LIMIT 60`,
          [user.id],
        );
        return {
          accountId: user.id,
          perMonth: user.role === "member" ? socialPostLimit(held.rows[0]?.package) : 0,
          posts: rows.map(shown),
        };
      });
    },
    /** Approves (with the text as the owner left it) or refuses a waiting post. */
    async decide(headers: Headers, id: unknown, approve: boolean, text: unknown) {
      const post = postId(id);
      const body = approve ? postText(text) : null;
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        const user = await access.authority(client, session);
        const done = await client.query(
          `UPDATE social_post SET status = $3, body = COALESCE($4, body), decided_at = now()
            WHERE id = $1 AND account_id = $2 AND status = 'waiting'`,
          [post, user.id, approve ? "approved" : "refused", body],
        );
        if (done.rowCount !== 1) throw new AccountAccessError(409, "POST_DECIDED");
        // Decided, its notice is read: no push about it goes out any more.
        await client.query(
          `UPDATE account_activity SET read_at = clock_timestamp()
            WHERE recipient_id = $1 AND kind = 'social_post' AND subject_id = $2 AND read_at IS NULL`,
          [user.id, post],
        );
      });
    },
    /** The administration's queue: approved posts to publish, then the latest published. */
    async queue(headers: Headers, now = new Date()) {
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true, "read");
        await prepareDuePosts(client, now, null);
        const ready = await client.query<Row>(
          `SELECT ${columns} WHERE p.status = 'approved' ORDER BY p.decided_at, p.id`,
        );
        const published = await client.query<Row>(
          `SELECT ${columns} WHERE p.status = 'published' ORDER BY p.published_at DESC LIMIT 20`,
        );
        const waiting = await client.query<{ count: number }>(
          "SELECT count(*)::integer AS count FROM social_post WHERE status = 'waiting'",
        );
        return {
          operatorId: operator.id,
          ready: ready.rows.map(shown),
          published: published.rows.map(shown),
          waiting: waiting.rows[0]?.count ?? 0,
        };
      });
    },
    /**
     * The post's picture as a JPEG for the administration to download: Instagram on a computer
     * does not take every WebP. Null when the business has no picture.
     */
    async picture(headers: Headers, id: unknown): Promise<Buffer | null> {
      const post = postId(id);
      const session = await access.session(headers);
      const bytes = await accountTransaction(pool, async (client) => {
        await access.authority(client, session, true, "read");
        const { rows } = await client.query<{ bytes: Buffer }>(
          `SELECT i.bytes FROM social_post p JOIN directory_business b ON b.id = p.business_id
             JOIN directory_business_image i ON i.business_id = p.business_id
            WHERE p.id = $1
            ORDER BY CASE i.kind WHEN 'cover' THEN 0 WHEN 'gallery' THEN 1 ELSE 2 END,
              ${galleryRank("b.gallery_order", "i.slot")} LIMIT 1`,
          [post],
        );
        return rows[0]?.bytes ?? null;
      });
      return (
        bytes && sharp(bytes).flatten({ background: "#ffffff" }).jpeg({ quality: 90 }).toBuffer()
      );
    },
    /** Marks an approved post published, with the post's address if the administrator has it. */
    async publish(headers: Headers, id: unknown, link: unknown) {
      const post = postId(id);
      const address = typeof link === "string" ? link.trim() : "";
      if (address && (address.length > 500 || !/^https:\/\/\S+$/.test(address)))
        throw new AccountAccessError(400, "INVALID_LINK");
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true);
        const done = await client.query(
          `UPDATE social_post SET status = 'published', published_at = now(), published_by = $2,
                  link = $3 WHERE id = $1 AND status = 'approved'`,
          [post, operator.id, address || null],
        );
        if (done.rowCount !== 1) throw new AccountAccessError(409, "POST_DECIDED");
      });
    },
  };
}

export function getSocialPosts() {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createSocialPosts(auth, pool) : null;
}
