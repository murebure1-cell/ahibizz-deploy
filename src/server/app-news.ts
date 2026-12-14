import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  type AppNewsAdmin,
  type AppNewsInput,
  type AppNewsText,
  type AppNewsView,
  appNewsId,
  appNewsLocales,
  appNewsTargetArticle,
  appNewsTargetBusiness,
  appNewsTargetOffered,
  readAppNewsTarget,
} from "../lib/app-news";
import type { Locale, TargetLocale } from "../lib/i18n/locales";
import { readAccountJson } from "./account-http";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { readAuthConfiguration } from "./auth/config";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";
import { publicBusinessWhere } from "./directory/read-service";

/**
 * "Novosti u aplikaciji" (migration 0097, the owner's "ok radi" of 2026-12-12). The
 * administration alone writes, publishes, withdraws and deletes; every such call asks for the
 * administrator's account in its own transaction. A signed-in person reads only the newest
 * published announcement she has not seen, and closing it is recorded for her account, so it
 * does not come back on another device. Nothing here sends an e-mail or a push notification.
 */
function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}
type Client = Pick<PoolClient, "query">;

/** An announcement's version: the moment of its last change, in milliseconds. */
const versionSql =
  "floor(extract(epoch FROM coalesce(n.updated_at, n.created_at)) * 1000)::bigint::text";
/** Today on Sarajevo's clock, the day "Prikazuj do" is compared with. */
const todaySql = "(now() AT TIME ZONE 'Europe/Sarajevo')::date";

const adminColumns = `n.id, n.status, n.title, n.body, n.button_label AS "buttonLabel",
  n.button_target AS "buttonTarget", n.shows_until::text AS "showsUntil",
  n.published_at AS "publishedAt", n.withdrawn_at AS "withdrawnAt", n.created_at AS "createdAt",
  ${versionSql} AS version,
  COALESCE((SELECT jsonb_object_agg(t.locale, jsonb_build_object(
              'title', t.title, 'body', t.body, 'button', t.button_label))
            FROM app_news_translation t WHERE t.news_id = n.id), '{}'::jsonb) AS translations`;

type AdminRow = {
  id: string;
  status: AppNewsAdmin["status"];
  title: string;
  body: string;
  buttonLabel: string | null;
  buttonTarget: string | null;
  showsUntil: string | null;
  publishedAt: Date | null;
  withdrawnAt: Date | null;
  createdAt: Date;
  version: string;
  translations: Partial<Record<TargetLocale, AppNewsText>>;
};
const moment = (value: Date | null) => (value ? new Date(value).toISOString() : null);
function adminShaped(row: AdminRow): AppNewsAdmin {
  return {
    id: row.id,
    status: row.status,
    title: row.title,
    body: row.body,
    button:
      row.buttonLabel && row.buttonTarget
        ? { label: row.buttonLabel, target: row.buttonTarget }
        : null,
    showsUntil: row.showsUntil,
    translations: row.translations ?? {},
    publishedAt: moment(row.publishedAt),
    withdrawnAt: moment(row.withdrawnAt),
    createdAt: new Date(row.createdAt).toISOString(),
    version: row.version,
  };
}

/**
 * The one announcement a person is shown (`$1` the account, `$2` her language): the newest
 * published one that is newer than her account and than everything she has closed, and still
 * within its "Prikazuj do". A translation into her language replaces the Bosnian text.
 */
export const currentAppNewsSql = `SELECT n.id, COALESCE(t.title, n.title) AS title,
    COALESCE(t.body, n.body) AS body,
    CASE WHEN n.button_label IS NULL THEN NULL
         ELSE COALESCE(t.button_label, n.button_label) END AS "buttonLabel",
    n.button_target AS "buttonTarget"
  FROM app_news n
  JOIN auth_user u ON u.id = $1
  LEFT JOIN app_news_seen s ON s.user_id = u.id
  LEFT JOIN app_news_translation t ON t.news_id = n.id AND t.locale = $2
  WHERE n.status = 'published'
    AND n.published_at > u."createdAt"
    AND (s.user_id IS NULL OR n.published_at > s.seen_through)
    AND (n.shows_until IS NULL OR n.shows_until >= ${todaySql})
  ORDER BY n.published_at DESC, n.id DESC
  LIMIT 1`;

/**
 * Closing an announcement (`$1` the account, `$2` the announcement): it and every older one
 * count as seen from now on. A mark never moves back, so an older announcement closed on a
 * device that was late changes nothing.
 */
export const markAppNewsSeenSql = `INSERT INTO app_news_seen (user_id, seen_through, news_id)
  SELECT $1, n.published_at, n.id FROM app_news n
   WHERE n.id = $2 AND n.published_at IS NOT NULL
  ON CONFLICT (user_id) DO UPDATE
    SET seen_through = EXCLUDED.seen_through, news_id = EXCLUDED.news_id, seen_at = now()
    WHERE app_news_seen.seen_through < EXCLUDED.seen_through`;

/** Whether the page a button leads to is there for everyone; a list page always is. */
async function targetOpen(client: Client, target: string, publicOnly: boolean): Promise<boolean> {
  const business = appNewsTargetBusiness(target);
  if (business) {
    const found = await client.query(
      publicOnly
        ? `SELECT 1 FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
            WHERE b.id = $1 AND ${publicBusinessWhere}`
        : "SELECT 1 FROM directory_business b WHERE b.id = $1 AND b.deleted_at IS NULL",
      [business],
    );
    return found.rowCount === 1;
  }
  const article = appNewsTargetArticle(target);
  if (article) {
    const found = await client.query(
      `SELECT 1 FROM blog_article a WHERE a.slug = $1${
        publicOnly ? " AND a.published_at IS NOT NULL" : ""
      }`,
      [article],
    );
    return found.rowCount === 1;
  }
  return true;
}

export type AppNewsSave = AppNewsInput & {
  /** The announcement to change; none makes a new draft. */
  id?: string | null;
  /**
   * The announcement's version when the form was opened. One changed since (published or
   * withdrawn in another tab, say) is not overwritten: the save is refused with NEWS_CHANGED.
   */
  expectedVersion?: string | null;
};

export function createAppNewsStore(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  const target = (id: unknown) => appNewsId(id) ?? fail(400, "INVALID_REQUEST");
  const version = (value: unknown) =>
    value === undefined || value === null
      ? null
      : typeof value === "string" && /^\d{1,16}$/.test(value)
        ? value
        : fail(400, "INVALID_REQUEST");
  /** Why a change touched no row: gone, changed since the form was opened, or in another state. */
  async function refusal(client: Client, id: string, expected: string | null): Promise<never> {
    const { rows } = await client.query<{ version: string }>(
      `SELECT ${versionSql} AS version FROM app_news n WHERE n.id = $1`,
      [id],
    );
    if (!rows[0]) fail(404, "NEWS_NOT_FOUND");
    if (expected && rows[0].version !== expected) fail(409, "NEWS_CHANGED");
    return fail(409, "NEWS_STATE");
  }
  return {
    /** Every announcement, the newest first. */
    async list(headers: Headers) {
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true, "read");
        const { rows } = await client.query<AdminRow>(
          `SELECT ${adminColumns} FROM app_news n
           ORDER BY COALESCE(n.published_at, n.created_at) DESC, n.id LIMIT 200`,
        );
        return { operatorId: operator.id, news: rows.map(adminShaped) };
      });
    },

    /**
     * Makes a draft or changes a draft or a published announcement; a withdrawn one is not
     * changed any more. Changing a published announcement does not show it again to anyone who
     * has closed it.
     */
    async save(headers: Headers, input: AppNewsSave) {
      const id = input.id ? target(input.id) : null;
      const expected = version(input.expectedVersion);
      // The button leads to a page of this app, whoever calls: the form's own rule, kept here too.
      if (input.button && readAppNewsTarget(input.button.target) !== input.button.target)
        fail(400, "INVALID_REQUEST");
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true);
        if (input.button && !(await targetOpen(client, input.button.target, false)))
          fail(404, "TARGET_NOT_FOUND");
        const values = [
          input.title,
          input.body,
          input.button?.label ?? null,
          input.button?.target ?? null,
          input.showsUntil,
          operator.id,
        ];
        let saved: string;
        if (id) {
          const result = await client.query(
            `UPDATE app_news n SET title = $2, body = $3, button_label = $4, button_target = $5,
               shows_until = $6::date, updated_by = $7, updated_at = now()
             WHERE n.id = $1 AND n.status IN ('draft', 'published')
               AND ($8::text IS NULL OR ${versionSql} = $8::text)`,
            [id, ...values, expected],
          );
          if (!result.rowCount) await refusal(client, id, expected);
          saved = id;
          await client.query("DELETE FROM app_news_translation WHERE news_id = $1", [saved]);
        } else {
          saved = randomUUID();
          await client.query(
            `INSERT INTO app_news (id, title, body, button_label, button_target, shows_until,
               created_by)
             VALUES ($1, $2, $3, $4, $5, $6::date, $7)`,
            [saved, ...values],
          );
        }
        for (const locale of appNewsLocales) {
          const text = input.translations[locale];
          if (text)
            await client.query(
              `INSERT INTO app_news_translation (news_id, locale, title, body, button_label)
               VALUES ($1, $2, $3, $4, $5)`,
              [saved, locale, text.title, text.body, input.button ? text.button : null],
            );
        }
        return { id: saved };
      });
    },

    /**
     * Publishes a draft: from this moment every signed-in person whose account is older sees it
     * once. One whose "Prikazuj do" has passed is not published.
     */
    async publish(headers: Headers, id: unknown, expectedVersion?: unknown) {
      const news = target(id);
      const expected = version(expectedVersion);
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true);
        const result = await client.query(
          `UPDATE app_news n SET status = 'published', published_at = now(), updated_by = $2,
             updated_at = now()
           WHERE n.id = $1 AND n.status = 'draft'
             AND ($3::text IS NULL OR ${versionSql} = $3::text)
             AND (n.shows_until IS NULL OR n.shows_until >= ${todaySql})`,
          [news, operator.id, expected],
        );
        if (result.rowCount) return;
        const past = await client.query(
          `SELECT 1 FROM app_news n WHERE n.id = $1 AND n.status = 'draft'
             AND ($2::text IS NULL OR ${versionSql} = $2::text) AND n.shows_until < ${todaySql}`,
          [news, expected],
        );
        if (past.rowCount) fail(409, "NEWS_EXPIRED");
        await refusal(client, news, expected);
      });
    },

    /** Takes a published announcement back at once; nobody is shown it from then on. */
    async withdraw(headers: Headers, id: unknown, expectedVersion?: unknown) {
      const news = target(id);
      const expected = version(expectedVersion);
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, session, true);
        const result = await client.query(
          `UPDATE app_news n SET status = 'withdrawn', withdrawn_at = now(), updated_by = $2,
             updated_at = now()
           WHERE n.id = $1 AND n.status = 'published'
             AND ($3::text IS NULL OR ${versionSql} = $3::text)`,
          [news, operator.id, expected],
        );
        if (!result.rowCount) await refusal(client, news, expected);
      });
    },

    /**
     * Deletes a draft with its translations; one that is already gone is not an error. What was
     * published stays in the list, withdrawn or not.
     */
    async remove(headers: Headers, id: unknown) {
      const news = target(id);
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        await access.authority(client, session, true);
        const result = await client.query(
          "DELETE FROM app_news n WHERE n.id = $1 AND n.status = 'draft'",
          [news],
        );
        if (result.rowCount) return;
        const left = await client.query("SELECT 1 FROM app_news n WHERE n.id = $1", [news]);
        if (left.rowCount) fail(409, "NEWS_STATE");
      });
    },

    /**
     * What the signed-in person behind these headers is shown now, in her language, or null:
     * nothing new for her. A guest and an account that may not use the app are refused, as
     * everywhere. A button whose business or article is no longer public is left out.
     */
    async current(
      headers: Headers,
      locale: Locale,
    ): Promise<{ accountId: string; news: AppNewsView } | null> {
      const session = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const user = await access.authority(client, session, false, "read");
        const { rows } = await client.query<{
          id: string;
          title: string;
          body: string;
          buttonLabel: string | null;
          buttonTarget: string | null;
        }>(currentAppNewsSql, [user.id, locale]);
        const row = rows[0];
        if (!row) return null;
        const button =
          row.buttonLabel &&
          row.buttonTarget &&
          // The table's own guard says it is a path; the list of pages is asked once more.
          readAppNewsTarget(row.buttonTarget) === row.buttonTarget &&
          appNewsTargetOffered(row.buttonTarget) &&
          (await targetOpen(client, row.buttonTarget, true))
            ? { label: row.buttonLabel, target: row.buttonTarget }
            : null;
        return {
          accountId: user.id,
          news: { id: row.id, title: row.title, body: row.body, button },
        };
      });
    },

    /**
     * The person closed an announcement: it and every older one are seen, for her account. The
     * call names the account the page was drawn for, so a page left open after switching
     * accounts never marks the other one. A draft, or an id that names nothing, is not found.
     */
    async seen(headers: Headers, id: unknown) {
      const news = target(id);
      if (!headers.get("X-AhiBizz-Account-ID")) fail(401, "ACCOUNT_IDENTITY_CHANGED");
      const session = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        const user = await access.authority(client, session);
        const known = await client.query(
          "SELECT 1 FROM app_news n WHERE n.id = $1 AND n.published_at IS NOT NULL",
          [news],
        );
        if (!known.rowCount) fail(404, "NEWS_NOT_FOUND");
        await client.query(markAppNewsSeenSql, [user.id, news]);
      });
    },
  };
}

export type AppNewsStore = ReturnType<typeof createAppNewsStore>;

export function getAppNewsStore(): AppNewsStore | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createAppNewsStore(auth, pool) : null;
}

/**
 * What "Preuzmi svoje podatke" says of the announcements: which one the account closed last and
 * when, or null when it has closed none.
 */
export async function exportAppNewsSeen(client: Client, accountId: string) {
  const { rows } = await client.query(
    `SELECT n.title AS "announcement", s.seen_at AS "closedAt"
       FROM app_news_seen s LEFT JOIN app_news n ON n.id = s.news_id WHERE s.user_id = $1`,
    [accountId],
  );
  return rows[0] ?? null;
}

const reply = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", Pragma: "no-cache" },
  });

/**
 * POST /api/app-news/seen with {id}: the signed-in person closed that announcement. It comes
 * from the app's own origin, as every other change a person makes.
 */
export function createAppNewsHttpHandler({
  store,
  baseURL,
}: {
  store: Pick<AppNewsStore, "seen">;
  baseURL: string;
}) {
  return async (request: Request) => {
    try {
      const url = new URL(request.url);
      if (url.pathname !== "/api/app-news/seen" || url.search)
        return reply({ code: "NOT_FOUND" }, 404);
      if (request.method !== "POST") return reply({ code: "METHOD_NOT_ALLOWED" }, 405);
      if (request.headers.get("origin") !== new URL(baseURL).origin)
        return reply({ code: "INVALID_ORIGIN" }, 403);
      if (
        request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !==
        "application/json"
      )
        return reply({ code: "INVALID_CONTENT_TYPE" }, 415);
      const input = await readAccountJson(request);
      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        Object.keys(input).join() !== "id"
      )
        return reply({ code: "INVALID_REQUEST" }, 400);
      await store.seen(request.headers, (input as { id: unknown }).id);
      return reply({ seen: true });
    } catch (error) {
      if (error instanceof AccountAccessError) return reply({ code: error.code }, error.status);
      return reply({ code: "APP_NEWS_UNAVAILABLE" }, 503);
    }
  };
}

export async function handleAppNewsRequest(request: Request) {
  try {
    const config = readAuthConfiguration(),
      store = getAppNewsStore();
    if (!config || !store) return reply({ code: "APP_NEWS_UNAVAILABLE" }, 503);
    return createAppNewsHttpHandler({ store, baseURL: config.baseURL })(request);
  } catch {
    return reply({ code: "APP_NEWS_UNAVAILABLE" }, 503);
  }
}
