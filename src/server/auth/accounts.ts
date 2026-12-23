import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { StatisticsPeriod } from "../../lib/admin-overview";
import { authReturnLinks } from "../../lib/auth-return";
import { readOwnerOverview } from "../account-overview";
import { readAdminStatisticsRows } from "../admin-statistics";
import { readAdminNow } from "../admin-today";
import { readBusinessToday } from "../business-today";
import { deviceLabel, queueNotice } from "../notice-mail";
import { recordFirstAccess } from "../preregistration/access";
import { logUnavailable } from "../system-log";
import { inTransaction } from "../transaction";
import { clearAttempts, countAttempt } from "./attempt-limit";
import { bootstrapInitialOwnerRecord, InitialOwnerError } from "./initial-owner";
import { authMailOutcome } from "./mail";
import {
  type AccountApproval,
  type AuthService,
  type CurrentAuthUser,
  getAuthDatabasePool,
  getAuthService,
} from "./service";

export type AccountLocale = "bs" | "en" | "de" | "ar" | "tr";
export type AccountAppearance = "system" | "light" | "dark";
export type SafeAccountProfile = CurrentAuthUser & {
  locale: AccountLocale;
  appearance: AccountAppearance;
};
export type AccountNavigationProfile = {
  profile: SafeAccountProfile;
  kind: "personal" | "administration";
  founder: boolean;
  /** The administration marked the account "Inspektor": the menus show its tasks. */
  inspector: boolean;
  /** The account has a business of its own: "Moj profil" is drawn as an owner's at once. */
  business: boolean;
  /** The version of the person's own picture, or null while there is none. */
  photoVersion: number | null;
};
/**
 * "Članovi": one list of every account. `all`, `unverified` (no confirmed address, whatever the
 * approval) and `active` (approved and confirmed) are the filters the screen shows; the three
 * approval states stay for older callers such as the inspectors' search.
 */
export const accountListFilters = [
  "all",
  "unverified",
  "active",
  "pending",
  "approved",
  "suspended",
] as const;
export type AccountListFilter = (typeof accountListFilters)[number];
export type AccountListInput = { approval: AccountListFilter; page: number; q: string };
export type AccountListCounts = Record<
  "all" | "unverified" | "active" | "pending" | "suspended",
  number
>;
export type AccountListDetail = { createdAt: string; businesses: number; package: string };
export type AccountListPage = {
  accounts: SafeAccountProfile[];
  approval: AccountListFilter;
  page: number;
  hasMore: boolean;
  limit: 30;
  counts: AccountListCounts;
  details: Record<string, AccountListDetail>;
};
const filterSql: Record<AccountListFilter, string> = {
  all: "true",
  unverified: 'NOT u."emailVerified"',
  active: "u.approval='approved' AND u.\"emailVerified\"",
  pending: "u.approval='pending'",
  approved: "u.approval='approved'",
  suspended: "u.approval='suspended'",
};
export class AccountAccessError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    /** Seconds until a full limit (429) opens again, for the Retry-After header. */
    readonly retryAfter?: number,
  ) {
    super("Account action could not be completed.");
  }
}
const approvals: AccountApproval[] = ["pending", "approved", "suspended"];
const profileColumns =
  "u.id, u.name, u.email, u.\"emailVerified\", u.role, u.approval, COALESCE(p.locale, 'bs') AS locale, COALESCE(p.appearance, 'dark') AS appearance";
const profileJoin = "auth_user u LEFT JOIN auth_account_preferences p ON p.user_id = u.id";
function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}

/** An account that may use the app: approved, with a confirmed e-mail and a known role. */
export function eligible(
  user: CurrentAuthUser | undefined,
  owner = false,
): asserts user is CurrentAuthUser {
  if (!user) fail(401, "AUTHENTICATION_REQUIRED");
  if (user.approval === "suspended") fail(403, "ACCOUNT_SUSPENDED");
  if (user.approval !== "approved") fail(403, "ACCOUNT_PENDING_APPROVAL");
  if (user.emailVerified !== true) fail(403, "EMAIL_NOT_VERIFIED");
  if (user.role !== "member" && user.role !== "owner") fail(403, "ACCOUNT_ACCESS_DENIED");
  if (owner && user.role !== "owner") fail(403, "OWNER_REQUIRED");
}
function object(input: unknown, allowed: string[]): Record<string, unknown> {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !allowed.includes(key))
  )
    fail(400, "UNEXPECTED_FIELD");
  return input as Record<string, unknown>;
}
export function parseAccountListInput(input: unknown): AccountListInput {
  const value = object(input, ["approval", "page", "q"]);
  if (
    !accountListFilters.includes(value.approval as AccountListFilter) ||
    typeof value.page !== "number" ||
    !Number.isSafeInteger(value.page) ||
    value.page < 1 ||
    value.page > 1000 ||
    (value.q !== undefined &&
      (typeof value.q !== "string" || /\p{Cc}/u.test(value.q) || value.q.trim().length > 80))
  )
    fail(400, "INVALID_ACCOUNT_QUERY");
  return {
    approval: value.approval as AccountListFilter,
    page: value.page,
    q: typeof value.q === "string" ? value.q.trim() : "",
  };
}
const validName = (name: unknown): name is string =>
  typeof name === "string" &&
  name.trim().length >= 1 &&
  name.trim().length <= 100 &&
  ![...name].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
async function rename(client: Pick<PoolClient, "query">, id: string, name: string) {
  await client.query('UPDATE auth_user SET name = $1, "updatedAt" = now() WHERE id = $2', [
    name.trim(),
    id,
  ]);
  const bumped = await client.query(
    "INSERT INTO personal_profile(user_id,version) VALUES($1,1) ON CONFLICT(user_id) DO UPDATE SET version=personal_profile.version+1,updated_at=now() WHERE personal_profile.version<2147483647 RETURNING version",
    [id],
  );
  if (bumped.rowCount !== 1) fail(409, "VERSION_CONFLICT");
}
function updateInput(input: unknown) {
  const value = object(input, ["name", "locale", "appearance", "expectedAppearance"]);
  if (Object.keys(value).length === 0) fail(400, "INVALID_PROFILE");
  if (Object.hasOwn(value, "name") && !validName(value.name)) fail(400, "INVALID_PROFILE");
  if (
    Object.hasOwn(value, "locale") &&
    !["bs", "en", "de", "ar", "tr"].includes(value.locale as string)
  )
    fail(400, "INVALID_PROFILE");
  if (
    Object.hasOwn(value, "appearance") &&
    !["system", "light", "dark"].includes(value.appearance as string)
  )
    fail(400, "INVALID_PROFILE");
  if (
    Object.hasOwn(value, "expectedAppearance") &&
    (!Object.hasOwn(value, "appearance") ||
      !["system", "light", "dark"].includes(value.expectedAppearance as string))
  )
    fail(400, "INVALID_PROFILE");
  return value as {
    name?: string;
    locale?: AccountLocale;
    appearance?: AccountAppearance;
    expectedAppearance?: AccountAppearance;
  };
}
async function profile(client: Pick<PoolClient, "query">, id: string): Promise<SafeAccountProfile> {
  const result = await client.query<SafeAccountProfile>(
    `SELECT ${profileColumns} FROM ${profileJoin} WHERE u.id = $1`,
    [id],
  );
  if (!result.rows[0]) fail(404, "ACCOUNT_NOT_FOUND");
  return result.rows[0];
}
export async function accountTransaction<T>(
  pool: Pool,
  body: (client: PoolClient) => Promise<T>,
): Promise<T> {
  try {
    return await inTransaction(pool, body);
  } catch (error) {
    if (error instanceof AccountAccessError) throw error;
    logUnavailable("Account transaction", error);
    throw new AccountAccessError(503, "ACCOUNT_UNAVAILABLE");
  }
}

/** The session a request carries, and the account its screen was drawn for when it names one. */
export type SignedSession = {
  id: string;
  userId: string;
  token: string;
  expectedAccountId?: string | null;
};

/**
 * The one check of who is asking, inside the caller's transaction: the account may use the app,
 * it is the one the screen was drawn for, and the session still stands. `others` are locked
 * with it, always in the order of their ids, so two requests never wait for each other in a
 * circle. A "read" shares the lock: one person's parallel reads do not wait for each other,
 * while a suspension, a role change or a revoked session still fences them.
 */
export async function lockAccounts(
  client: Pick<PoolClient, "query">,
  signed: SignedSession,
  others: string[] = [],
  lock: "read" | "write" = "write",
): Promise<{ actor: CurrentAuthUser; users: CurrentAuthUser[] }> {
  const { rows: users } = await client.query<CurrentAuthUser>(
    `SELECT id,name,email,"emailVerified",role,approval FROM auth_user WHERE id=ANY($1::text[]) ORDER BY id ${lockClause[lock]}`,
    [[...new Set([signed.userId, ...others])].sort()],
  );
  const actor = users.find((user) => user.id === signed.userId);
  eligible(actor);
  if (signed.expectedAccountId != null && signed.expectedAccountId !== actor.id)
    fail(401, "ACCOUNT_IDENTITY_CHANGED");
  await freshSession(client, signed, lock);
  return { actor, users };
}
const lockClause = { read: "FOR SHARE", write: "FOR UPDATE" } as const;

/** Whether the session still stands at this moment; asked again after a wait for another row. */
export async function freshSession(
  client: Pick<PoolClient, "query">,
  signed: SignedSession,
  lock: "read" | "write" = "write",
) {
  const { rowCount } = await client.query(
    `WITH locked_session AS MATERIALIZED (SELECT id,"expiresAt" FROM auth_session WHERE id=$1 AND "userId"=$2 AND token=$3 ${lockClause[lock]}) SELECT id FROM locked_session WHERE "expiresAt">clock_timestamp()`,
    [signed.id, signed.userId, signed.token],
  );
  if (rowCount !== 1) fail(401, "AUTHENTICATION_REQUIRED");
}

export function createAccountAccess(auth: AuthService) {
  async function session(headers: Headers) {
    const expectedAccountId = headers.get("X-AhiBizz-Account-ID");
    if (expectedAccountId !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(expectedAccountId))
      fail(400, "INVALID_PROFILE");
    try {
      const result = await auth.api.getSession({
        headers,
        query: { disableCookieCache: true, disableRefresh: true },
      });
      if (!result?.session || result.session.userId !== result.user.id)
        fail(401, "AUTHENTICATION_REQUIRED");
      return { ...result.session, expectedAccountId };
    } catch (error) {
      if (error instanceof AccountAccessError) throw error;
      logUnavailable("Account session", error);
      throw new AccountAccessError(503, "ACCOUNT_UNAVAILABLE");
    }
  }
  async function authority(
    client: PoolClient,
    current: SignedSession,
    owner = false,
    lock: "read" | "write" = "write",
  ) {
    const { actor } = await lockAccounts(client, current, [], lock);
    eligible(actor, owner);
    return actor;
  }
  return { session, authority };
}

/** Sets the approval, signs the account out everywhere and records the decision. */
async function changeApproval(
  client: Pick<PoolClient, "query">,
  actor: Pick<CurrentAuthUser, "id">,
  target: CurrentAuthUser,
  next: AccountApproval,
): Promise<string> {
  const updated = await client.query(
    'UPDATE auth_user SET approval = $1, "updatedAt" = now() WHERE id = $2 AND approval = $3',
    [next, target.id, target.approval],
  );
  if (updated.rowCount !== 1) fail(409, "APPROVAL_CONFLICT");
  await client.query('DELETE FROM auth_session WHERE "userId" = $1', [target.id]);
  const decisionId = randomUUID();
  await client.query(
    "INSERT INTO auth_account_audit (id, actor_user_id, target_user_id, action, previous_approval, next_approval, previous_role, next_role) VALUES ($1, $2, $3, 'approval', $4, $5, $6, $6)",
    [decisionId, actor.id, target.id, target.approval, next, target.role],
  );
  return decisionId;
}

/**
 * Suspends an account inside the caller's transaction: the one path for the approval list and
 * for the administration's "Suspenduj cijeli nalog" (src/server/moderation/service.ts). The
 * caller has locked the target row FOR UPDATE and checked that it may be suspended. Returns the
 * audit row's id.
 */
export async function suspendAccountInTransaction(
  client: Pick<PoolClient, "query">,
  actor: Pick<CurrentAuthUser, "id">,
  target: CurrentAuthUser,
): Promise<string> {
  const decisionId = await changeApproval(client, actor, target, "suspended");
  await client.query("DELETE FROM account_approval_email WHERE user_id = $1", [target.id]);
  return decisionId;
}

export function createAccountService({ auth, pool }: { auth: AuthService; pool: Pool }) {
  const { session, authority } = createAccountAccess(auth);
  async function read(headers: Headers): Promise<SafeAccountProfile> {
    const current = await session(headers);
    return accountTransaction(pool, async (client) => {
      const user = await authority(client, current, false, "read");
      return profile(client, user.id);
    });
  }
  /**
   * The web administration's reads (src/server/admin/http.ts). Each one is owner-only; a download
   * link may come without the expected account header, the session still has to be the owner.
   */
  async function adminRead<T>(
    headers: Headers,
    body: (client: PoolClient) => Promise<T>,
    requireExpected = true,
  ): Promise<T> {
    const current = await session(headers);
    if (requireExpected && !current.expectedAccountId) fail(401, "ACCOUNT_IDENTITY_CHANGED");
    return accountTransaction(pool, async (client) => {
      await authority(client, current, true, "read");
      return body(client);
    });
  }
  return {
    read,
    /**
     * Navigation needs the account kind from the same authenticated row as the profile. The
     * inspector mark is read by the rule of the inspection service (the same authority, then a
     * row in `inspector`), so the menus need not ask the inspector's own list to learn it.
     */
    async readNavigation(headers: Headers): Promise<AccountNavigationProfile> {
      const current = await session(headers);
      return accountTransaction(pool, async (client) => {
        const user = await authority(client, current, false, "read");
        const { rows } = await client.query<
          SafeAccountProfile & {
            account_kind: AccountNavigationProfile["kind"];
            founder: boolean;
            inspector: boolean;
            business: boolean;
            photoVersion: number | null;
          }
        >(
          `SELECT ${profileColumns}, u.account_kind, u.founder, EXISTS (SELECT 1 FROM inspector WHERE user_id = u.id) AS inspector,
                  EXISTS (SELECT 1 FROM directory_business b WHERE b.owner_user_id = u.id
                            AND b.deleted_at IS NULL AND b.status <> 'archived') AS business,
                  (SELECT version FROM personal_profile_image WHERE user_id = u.id AND kind = 'photo') AS "photoVersion"
             FROM ${profileJoin} WHERE u.id=$1`,
          [user.id],
        );
        const row = rows[0];
        if (!row || (row.account_kind !== "personal" && row.account_kind !== "administration"))
          fail(503, "ACCOUNT_UNAVAILABLE");
        const { account_kind: kind, founder, inspector, business, photoVersion, ...profile } = row;
        return {
          profile,
          kind,
          founder,
          inspector: inspector === true,
          business: business === true,
          photoVersion: photoVersion ?? null,
        };
      });
    },
    async changePassword(headers: Headers, input: unknown): Promise<void> {
      const { currentPassword, newPassword } = object(input, ["currentPassword", "newPassword"]);
      const { password } = await auth.$context;
      if (
        typeof currentPassword !== "string" ||
        !currentPassword.length ||
        currentPassword.length > password.config.maxPasswordLength ||
        typeof newPassword !== "string" ||
        newPassword.length < password.config.minPasswordLength ||
        newPassword.length > password.config.maxPasswordLength
      )
        fail(400, "INVALID_PASSWORD_LENGTH");
      if (newPassword.normalize("NFKC") === currentPassword.normalize("NFKC"))
        fail(400, "PASSWORD_UNCHANGED");
      const current = await session(headers);
      if (!current.expectedAccountId) fail(401, "ACCOUNT_IDENTITY_CHANGED");
      const limitKey = `account-password:${current.userId}`;
      const credential = await accountTransaction(pool, async (client) => {
        const user = await authority(client, current, false, "read");
        // Commit failed attempts, with one bounded window per account across devices and instances.
        const attempt = await countAttempt(client, limitKey, { windowSeconds: 60, max: 5 });
        if (!attempt.allowed) fail(429, "TOO_MANY_REQUESTS");
        return (
          await client.query<{ id: string; password: string | null }>(
            'SELECT id,password FROM auth_account WHERE "userId"=$1 AND "providerId"=\'credential\'',
            [user.id],
          )
        ).rows[0];
      });
      if (
        !credential?.password ||
        !(await password.verify({ hash: credential.password, password: currentPassword }))
      )
        fail(400, "INVALID_CURRENT_PASSWORD");
      // Hash off the database connection, then commit only if the session and old credential still match.
      const hash = await password.hash(newPassword);
      await accountTransaction(pool, async (client) => {
        const user = await authority(client, current);
        const updated = await client.query(
          'UPDATE auth_account SET password=$2, "updatedAt"=now() WHERE id=$1 AND "userId"=$3 AND password=$4',
          [credential.id, hash, user.id, credential.password],
        );
        if (updated.rowCount !== 1) fail(400, "INVALID_CURRENT_PASSWORD");
        await client.query('DELETE FROM auth_session WHERE "userId"=$1 AND id<>$2', [
          user.id,
          current.id,
        ]);
        await client.query(
          "DELETE FROM auth_verification WHERE value=$1 AND identifier LIKE 'reset-password:%'",
          [user.id],
        );
        await clearAttempts(client, limitKey);
        await queueNotice(client, "password-changed", user.id, {
          deviceLabel: deviceLabel(headers.get("user-agent")),
        });
      });
    },
    async overview(headers: Headers, home = false) {
      const current = await session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await authority(client, current, false, "read");
        // A pre-registered person who kept her session across the opening: her first access is
        // noted here. One statement on the primary key; the savepoint keeps a fault in it (a row
        // held by the import or the sender, say) from failing the read that every header makes.
        await client.query("SAVEPOINT first_access");
        try {
          await recordFirstAccess(client, actor.id);
          await client.query("RELEASE SAVEPOINT first_access");
        } catch {
          await client.query("ROLLBACK TO SAVEPOINT first_access");
        }
        return readOwnerOverview(client, actor.id, home);
      });
    },
    async businessToday(headers: Headers, selected: string | null) {
      const current = await session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await authority(client, current, false, "read");
        const value = await readBusinessToday(client, actor.id, selected);
        if (!value) fail(404, "BUSINESS_NOT_FOUND");
        return value;
      });
    },
    async update(headers: Headers, input: unknown): Promise<SafeAccountProfile> {
      const value = updateInput(input),
        current = await session(headers);
      return accountTransaction(pool, async (client) => {
        const user = await authority(client, current);
        if (
          value.expectedAppearance !== undefined &&
          (await profile(client, user.id)).appearance !== value.expectedAppearance
        )
          fail(409, "APPEARANCE_CONFLICT");
        if (value.name !== undefined) await rename(client, user.id, value.name);
        if (value.locale !== undefined || value.appearance !== undefined) {
          await client.query(
            "INSERT INTO auth_account_preferences (user_id, locale, appearance) VALUES ($1, COALESCE($2, 'bs'), COALESCE($3, 'dark')) ON CONFLICT (user_id) DO UPDATE SET locale = COALESCE($2, auth_account_preferences.locale), appearance = COALESCE($3, auth_account_preferences.appearance), updated_at = now()",
            [user.id, value.locale ?? null, value.appearance ?? null],
          );
        }
        return profile(client, user.id);
      });
    },
    adminRead,
    /** One change of the administration's, in a transaction that holds the administrator's row. */
    async adminWrite<T>(
      headers: Headers,
      body: (client: PoolClient, actor: CurrentAuthUser) => Promise<T>,
    ): Promise<T> {
      const current = await session(headers);
      if (!current.expectedAccountId) fail(401, "ACCOUNT_IDENTITY_CHANGED");
      return accountTransaction(pool, async (client) =>
        body(client, await authority(client, current, true)),
      );
    },
    adminToday(headers: Headers) {
      return adminRead(headers, readAdminNow);
    },
    adminStatistics(headers: Headers, days: StatisticsPeriod, download = false) {
      return adminRead(headers, (client) => readAdminStatisticsRows(client, days), !download);
    },
    /** Owner-only check before a message: a published business, or a member with an account. */
    adminMessageTarget(
      headers: Headers,
      { kind, targetId }: { kind: "business" | "person"; targetId: string },
    ): Promise<void> {
      return adminRead(headers, async (client) => {
        const { rowCount } = await client.query(
          kind === "business"
            ? "SELECT 1 FROM directory_business b JOIN auth_user u ON u.id=b.owner_user_id WHERE b.id=$1 AND b.status='published' AND b.deleted_at IS NULL AND u.erased_at IS NULL"
            : "SELECT 1 FROM auth_user WHERE id=$1 AND erased_at IS NULL",
          [targetId],
        );
        if (!rowCount)
          fail(
            kind === "business" ? 409 : 404,
            kind === "business" ? "BUSINESS_NOT_PUBLISHED" : "PERSON_NOT_FOUND",
          );
      });
    },
    async listPending(headers: Headers) {
      const current = await session(headers);
      return accountTransaction(pool, async (client) => {
        await authority(client, current, true);
        const result = await client.query<SafeAccountProfile>(
          `SELECT ${profileColumns} FROM ${profileJoin} WHERE u.approval = 'pending' ORDER BY u."createdAt", u.id LIMIT 101`,
        );
        return {
          accounts: result.rows.slice(0, 100),
          truncated: result.rows.length > 100,
          limit: 100 as const,
        };
      });
    },
    async listAccounts(
      headers: Headers,
      input: unknown,
      readyOnly = false,
    ): Promise<AccountListPage> {
      const value = parseAccountListInput(input);
      const current = await session(headers);
      return accountTransaction(pool, async (client) => {
        await authority(client, current, true);
        const pattern = value.q ? `%${value.q.replace(/[!%_]/g, "!$&")}%` : null;
        const search = `($1::text IS NULL OR u.name ILIKE $1 ESCAPE '!' OR u.email ILIKE $1 ESCAPE '!')`;
        const where = readyOnly
          ? `u.role='member' AND u."emailVerified" AND u.approval='pending'`
          : filterSql[value.approval];
        // Pending accounts wait oldest first; every other view shows the newest people first.
        const order = value.approval === "pending" ? "ASC" : "DESC";
        const result = await client.query<
          SafeAccountProfile & { created_at: Date; businesses: number; package: string }
        >(
          `SELECT ${profileColumns}, u."createdAt" AS created_at,
                  (SELECT count(*)::int FROM directory_business b WHERE b.owner_user_id=u.id AND b.deleted_at IS NULL) AS businesses,
                  COALESCE((SELECT package FROM account_package k WHERE k.user_id=u.id),'basic') AS package
             FROM ${profileJoin} WHERE u.erased_at IS NULL AND ${where} AND ${search}
             ORDER BY u."createdAt" ${order}, u.id LIMIT 31 OFFSET $2`,
          [pattern, (value.page - 1) * 30],
        );
        const counts = (
          await client.query<AccountListCounts>(
            `SELECT count(*)::int AS all,
                    count(*) FILTER (WHERE ${filterSql.unverified})::int AS unverified,
                    count(*) FILTER (WHERE ${filterSql.active})::int AS active,
                    count(*) FILTER (WHERE ${filterSql.pending})::int AS pending,
                    count(*) FILTER (WHERE ${filterSql.suspended})::int AS suspended
               FROM auth_user u WHERE u.erased_at IS NULL AND ${search}`,
            [pattern],
          )
        ).rows[0] as AccountListCounts;
        const rows = result.rows.slice(0, 30);
        return {
          accounts: rows.map(
            ({ created_at: _c, businesses: _b, package: _p, ...account }) => account,
          ),
          approval: value.approval,
          page: value.page,
          hasMore: result.rows.length > 30,
          limit: 30,
          counts,
          details: Object.fromEntries(
            rows.map((row) => [
              row.id,
              {
                createdAt: row.created_at.toISOString(),
                businesses: row.businesses,
                package: row.package,
              },
            ]),
          ),
        };
      });
    },
    /**
     * The administration sends a person the two mails she can ask for herself: a new link to
     * confirm her address, or a link to set a new password. better-auth makes and sends both,
     * exactly as on the sign-in page; nothing else about the account changes.
     */
    async sendAccountMail(
      headers: Headers,
      targetId: string,
      input: unknown,
    ): Promise<{ sent: "verification" | "password" }> {
      const value = object(input, ["send"]);
      if (
        (value.send !== "verification" && value.send !== "password") ||
        typeof targetId !== "string" ||
        targetId.length < 1 ||
        targetId.length > 128
      )
        fail(400, "INVALID_REQUEST");
      const current = await session(headers);
      const target = await accountTransaction(pool, async (client) => {
        await authority(client, current, true);
        return (
          await client.query<{ email: string; emailVerified: boolean; role: string }>(
            'SELECT email, "emailVerified", role FROM auth_user WHERE id=$1 AND erased_at IS NULL',
            [targetId],
          )
        ).rows[0];
      });
      if (!target) fail(404, "ACCOUNT_NOT_FOUND");
      if (target.role === "owner") fail(403, "OWNER_TARGET_FORBIDDEN");
      try {
        if (value.send === "verification") {
          if (target.emailVerified) fail(409, "EMAIL_ALREADY_VERIFIED");
          await auth.api.sendVerificationEmail({
            body: { email: target.email, callbackURL: authReturnLinks(undefined).verification },
          });
        } else {
          const outcome = { failed: false };
          await authMailOutcome.run(outcome, () =>
            auth.api.requestPasswordReset({
              body: { email: target.email, redirectTo: "/nova-lozinka" },
            }),
          );
          if (outcome.failed) fail(503, "MAIL_UNAVAILABLE");
        }
      } catch (error) {
        if (error instanceof AccountAccessError) throw error;
        fail(503, "MAIL_UNAVAILABLE");
      }
      return { sent: value.send };
    },
    /**
     * The administration corrects what was mistyped at sign-up: the name at any time, the address
     * only while nobody has confirmed it. A confirmed address is the key to the account, so a
     * request to move it is not decided here. `expected` is what the administrator was looking at.
     */
    async correct(headers: Headers, targetId: string, input: unknown): Promise<SafeAccountProfile> {
      const value = object(input, ["correct", "expected"]);
      const next = object(value.correct, ["name", "email"]),
        seen = object(value.expected, ["name", "email"]);
      const { name } = next;
      const email = typeof next.email === "string" ? next.email.trim().toLowerCase() : "";
      if (
        !validName(name) ||
        email.length > 254 ||
        !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(email) ||
        targetId.length < 1 ||
        targetId.length > 128
      )
        fail(400, "INVALID_PROFILE");
      const current = await session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await authority(client, current, true);
        const target = (
          await client.query<CurrentAuthUser>(
            'SELECT id, name, email, "emailVerified", role, approval FROM auth_user WHERE id=$1 AND erased_at IS NULL FOR UPDATE',
            [targetId],
          )
        ).rows[0];
        if (!target) fail(404, "ACCOUNT_NOT_FOUND");
        if (target.role === "owner" || actor.id === target.id) fail(403, "OWNER_TARGET_FORBIDDEN");
        if (target.name !== seen.name || target.email !== seen.email) fail(409, "ACCOUNT_CHANGED");
        const record = (action: "correct-name" | "correct-email") =>
          client.query(
            "INSERT INTO auth_account_audit (id, actor_user_id, target_user_id, action, previous_approval, next_approval, previous_role, next_role) VALUES ($1, $2, $3, $4, $5, $5, $6, $6)",
            [randomUUID(), actor.id, target.id, action, target.approval, target.role],
          );
        if (name.trim() !== target.name) {
          await rename(client, target.id, name);
          await record("correct-name");
        }
        if (email !== target.email.toLowerCase()) {
          if (target.emailVerified) fail(409, "EMAIL_ALREADY_VERIFIED");
          const taken = await client.query("SELECT 1 FROM auth_user WHERE lower(email)=$1", [
            email,
          ]);
          if (taken.rowCount) fail(409, "EMAIL_TAKEN");
          await client.query('UPDATE auth_user SET email=$1, "updatedAt"=now() WHERE id=$2', [
            email,
            target.id,
          ]);
          // A password link already sent to the wrong address must not open the account.
          await client.query(
            "DELETE FROM auth_verification WHERE value=$1 AND identifier LIKE 'reset-password:%'",
            [target.id],
          );
          await record("correct-email");
        }
        return profile(client, target.id);
      });
    },
    async decide(headers: Headers, targetId: string, input: unknown): Promise<SafeAccountProfile> {
      const value = object(input, ["approval", "expected"]);
      if (
        !["approved", "suspended"].includes(value.approval as string) ||
        !approvals.includes(value.expected as AccountApproval) ||
        typeof targetId !== "string" ||
        targetId.length < 1 ||
        targetId.length > 128
      )
        fail(400, "INVALID_DECISION");
      const current = await session(headers);
      return accountTransaction(pool, async (client) => {
        const actor = await authority(client, current, true);
        const target = (
          await client.query<CurrentAuthUser>(
            'SELECT id, name, email, "emailVerified", role, approval FROM auth_user WHERE id=$1 AND erased_at IS NULL FOR UPDATE',
            [targetId],
          )
        ).rows[0];
        if (!target) fail(404, "ACCOUNT_NOT_FOUND");
        if (target.role === "owner" || actor.id === target.id) fail(403, "OWNER_TARGET_FORBIDDEN");
        if (target.approval !== value.expected) fail(409, "APPROVAL_CONFLICT");
        if (target.approval === value.approval) return profile(client, target.id);
        if (value.approval === "suspended") {
          const decisionId = await suspendAccountInTransaction(client, actor, target);
          // A registration that is turned down is told, at its confirmed address only. Suspending
          // an approved account is the administration's own step with its own message (0071).
          if (target.approval === "pending" && target.emailVerified)
            await queueNotice(client, "account-rejected", target.id, {
              accountAuditId: decisionId,
            });
          return profile(client, target.id);
        }
        if (!target.emailVerified) fail(409, "EMAIL_NOT_VERIFIED");
        const decisionId = await changeApproval(client, actor, target, "approved");
        await client.query(
          `INSERT INTO account_approval_email(user_id, decision_id) VALUES ($1, $2)
           ON CONFLICT(user_id) DO UPDATE SET decision_id = EXCLUDED.decision_id,
               failures = 0, next_attempt_at = now(), claim_id = NULL, accepted_at = NULL`,
          [target.id, decisionId],
        );
        return profile(client, target.id);
      });
    },
  };
}

/** Explicit operator call only: promotes an already verified account when no owner exists. */
export async function bootstrapInitialOwner(
  pool: Pool,
  email: string,
): Promise<SafeAccountProfile> {
  try {
    return await bootstrapInitialOwnerRecord(pool, email);
  } catch (error) {
    if (error instanceof InitialOwnerError) throw new AccountAccessError(error.status, error.code);
    throw new AccountAccessError(503, "ACCOUNT_UNAVAILABLE");
  }
}

export type AccountService = ReturnType<typeof createAccountService>;
let accountService: AccountService | undefined;
export function getAccountService(): AccountService | null {
  if (accountService) return accountService;
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  if (!auth || !pool) return null;
  accountService = createAccountService({ auth, pool });
  return accountService;
}
