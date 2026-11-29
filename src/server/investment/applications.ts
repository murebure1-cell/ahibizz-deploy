import { createHmac, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import {
  type InvestorApplication,
  type InvestorApplicationInput,
  type InvestorCounts,
  type InvestorStatus,
  investorEmail,
  investorLimits,
  investorStatus,
  investorStatuses,
} from "../../lib/investment";
import { AccountAccessError, accountTransaction, createAccountAccess } from "../auth/accounts";
import { type AttemptRule, countAttempt } from "../auth/attempt-limit";
import { readAuthConfiguration } from "../auth/config";
import { type AuthService, getAuthDatabasePool, getAuthService } from "../auth/service";

/**
 * Investors' applications (AHI Investment, first phase; migration 0067). Anyone may send one,
 * signed in or not; only the administration reads, changes or deletes them. Nothing here sends
 * an e-mail, takes money or writes a person's details to a log.
 */

/**
 * The bounds on sending. One address may send a few times an hour, and so may one sender where
 * the ingress guard is trusted to name the client (AHIBIZZ_INGRESS_TRUST_CLIENT_IP; off today,
 * and then there is no such key). Neither can be used against anybody else.
 *
 * `everyone` is the one bound that all senders share, so it is kept away from them as far as it
 * can be: it counts only applications that are really stored, never a repeated or refused send,
 * and it is a day's ceiling the administration can still read through, not an hourly gate. A
 * flood from made-up addresses therefore stores at most this many rows a day; while it lasts,
 * the form says so and asks to try tomorrow.
 */
export const investorAttemptRules: {
  address: AttemptRule;
  sender: AttemptRule;
  everyone: AttemptRule;
} = {
  address: { windowSeconds: 60 * 60, max: 5 },
  sender: { windowSeconds: 60 * 60, max: 10 },
  everyone: { windowSeconds: 24 * 60 * 60, max: 200 },
};
/** A second send from the same address within this time is the same application. */
export const investorRepeatMinutes = 10;
export const investorPageSize = 30;

/**
 * A refused send says which bound refused it: "sender" is the person's own (the address, or the
 * client where it is known), "everyone" is the day's ceiling for all.
 */
export type InvestorSubmission =
  | { sent: true }
  | { sent: false; retryAfter: number; bound: "sender" | "everyone" };

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const columns = `a.id, a.created_at AS "createdAt", a.name, a.email, a.phone, a.town,
  a.amount_range AS amount, a.models, a.consent_at AS "consentAt", a.status,
  a.admin_note AS note, a.updated_at AS "updatedAt", u.name AS "updatedBy"`;
const source = "investor_application a LEFT JOIN auth_user u ON u.id = a.updated_by";

type Row = Omit<InvestorApplication, "createdAt" | "consentAt" | "updatedAt"> & {
  createdAt: Date;
  consentAt: Date;
  updatedAt: Date | null;
};
const shaped = (row: Row): InvestorApplication => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  consentAt: row.consentAt.toISOString(),
  updatedAt: row.updatedAt?.toISOString() ?? null,
});

function applicationId(value: unknown): string {
  if (typeof value !== "string" || !uuid.test(value))
    throw new AccountAccessError(400, "INVALID_REQUEST");
  return value;
}

/** The administrator's own note: plain text, line breaks allowed, bounded. */
export function readInvestorNote(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n?/g, "\n").trim();
  if (text.length > investorLimits.note) return null;
  for (const letter of text) {
    const code = letter.codePointAt(0) ?? 0;
    if ((code < 32 && letter !== "\n") || (code >= 127 && code < 160)) return null;
  }
  return text;
}

export function createInvestorApplications(
  auth: AuthService,
  pool: Pool,
  options: { secret: string; now?: () => number },
) {
  const access = createAccountAccess(auth);
  return {
    /**
     * Stores an application that `readInvestorApplication` has already checked. A send beyond
     * a bound (see `investorAttemptRules`) is refused and says when to try again. A repeated
     * send from the same address within `investorRepeatMinutes` stores nothing and still
     * answers as sent, so a double press or a retry after a lost answer never makes a second row.
     *
     * The attempt counters live in auth_attempt_limit under their own prefix; a key holds an
     * HMAC of the address or of the client, never the value itself. `sender` is the client as
     * the trusted ingress guard names it, or nothing.
     */
    async submit(
      input: InvestorApplicationInput,
      sender: string | null = null,
    ): Promise<InvestorSubmission> {
      const hmac = (value: string) =>
        createHmac("sha256", options.secret).update(value).digest("hex");
      const digest = hmac(input.email);
      const own: [string, AttemptRule][] = [
        [`investor-application:address:${digest}`, investorAttemptRules.address],
      ];
      if (sender && sender.length <= 64)
        own.push([`investor-application:sender:${hmac(sender)}`, investorAttemptRules.sender]);
      for (const [key, rule] of own) {
        const decision = await countAttempt(pool, key, rule, options.now);
        if (!decision.allowed)
          return { sent: false, retryAfter: decision.retryAfter, bound: "sender" };
      }
      return accountTransaction(pool, async (client): Promise<InvestorSubmission> => {
        // Two sends from one address wait for each other, so both cannot pass the check below.
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
          `investor-application:${digest}`,
        ]);
        const repeated = await client.query(
          `SELECT 1 FROM investor_application
           WHERE email = $1 AND created_at > now() - make_interval(mins => $2) LIMIT 1`,
          [input.email, investorRepeatMinutes],
        );
        if (repeated.rowCount) return { sent: true };
        // Counted only now, when a row is about to be stored; the count is kept either way.
        const room = await countAttempt(
          client,
          "investor-application:everyone",
          investorAttemptRules.everyone,
          options.now,
        );
        if (!room.allowed) return { sent: false, retryAfter: room.retryAfter, bound: "everyone" };
        await client.query(
          `INSERT INTO investor_application
             (id, name, email, phone, town, amount_range, models, consent_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7::text[], now())`,
          [
            randomUUID(),
            input.name,
            input.email,
            input.phone,
            input.town,
            input.amount,
            input.models,
          ],
        );
        return { sent: true };
      });
    },

    /**
     * Every application sent from one address, the newest first, whatever its state: how the
     * administration finds one to answer or to delete on request. The match is exact.
     */
    async find(headers: Headers, email: unknown) {
      const address = investorEmail(email);
      if (!address) throw new AccountAccessError(400, "INVALID_REQUEST");
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        await access.authority(client, current, true, "read");
        const result = await client.query<Row>(
          `SELECT ${columns} FROM ${source} WHERE a.email = $1
           ORDER BY a.created_at DESC, a.id LIMIT $2`,
          [address, investorPageSize],
        );
        return result.rows.map(shaped);
      });
    },

    /** One state of the list, the oldest first, with the count of every state. */
    async list(headers: Headers, status: InvestorStatus, page: number) {
      if (!investorStatus(status) || !Number.isSafeInteger(page) || page < 0 || page > 9999)
        throw new AccountAccessError(400, "INVALID_REQUEST");
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, current, true, "read");
        const result = await client.query<Row>(
          `SELECT ${columns} FROM ${source} WHERE a.status = $1
           ORDER BY a.created_at, a.id LIMIT $2 OFFSET $3`,
          [status, investorPageSize + 1, page * investorPageSize],
        );
        const counted = await client.query<{ status: InvestorStatus; count: number }>(
          "SELECT status, count(*)::int AS count FROM investor_application GROUP BY status",
        );
        const counts = Object.fromEntries(
          investorStatuses.map(({ id }) => [
            id,
            counted.rows.find((row) => row.status === id)?.count ?? 0,
          ]),
        ) as InvestorCounts;
        return {
          applications: result.rows.slice(0, investorPageSize).map(shaped),
          more: result.rows.length > investorPageSize,
          counts,
          operatorId: operator.id,
        };
      });
    },

    /** One application, or null when it is not there (deleted, or never was). */
    async read(headers: Headers, id: unknown) {
      const target = applicationId(id);
      const current = await access.session(headers);
      return accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, current, true, "read");
        const result = await client.query<Row>(`SELECT ${columns} FROM ${source} WHERE a.id = $1`, [
          target,
        ]);
        const row = result.rows[0];
        return { application: row ? shaped(row) : null, operatorId: operator.id };
      });
    },

    /** Sets the state and the note together, and marks who did it and when. */
    async update(headers: Headers, id: unknown, change: { status: unknown; note: unknown }) {
      const target = applicationId(id);
      const status = investorStatus(change.status);
      const note = readInvestorNote(change.note);
      if (!status || note === null) throw new AccountAccessError(400, "INVALID_REQUEST");
      const current = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        const operator = await access.authority(client, current, true);
        const result = await client.query(
          `UPDATE investor_application
           SET status = $2, admin_note = $3, updated_at = now(), updated_by = $4 WHERE id = $1`,
          [target, status, note, operator.id],
        );
        if (!result.rowCount) throw new AccountAccessError(404, "APPLICATION_NOT_FOUND");
      });
    },

    /**
     * Deletes one application for good, as its sender may ask at any time. Deleting one that is
     * already gone is not an error: a repeated press must not look like a failure.
     */
    async remove(headers: Headers, id: unknown) {
      const target = applicationId(id);
      const current = await access.session(headers);
      await accountTransaction(pool, async (client) => {
        await access.authority(client, current, true);
        await client.query("DELETE FROM investor_application WHERE id = $1", [target]);
      });
    },
  };
}

export type InvestorApplications = ReturnType<typeof createInvestorApplications>;
export type InvestorListPage = Awaited<ReturnType<InvestorApplications["list"]>>;

export function getInvestorApplications(): InvestorApplications | null {
  const auth = getAuthService(),
    pool = getAuthDatabasePool(),
    secret = readAuthConfiguration()?.secret;
  return auth && pool && secret ? createInvestorApplications(auth, pool, { secret }) : null;
}

/**
 * Binds an action of the administration's page to the administrator who saw the page, as the
 * support queue does: a session that changed meanwhile is refused instead of acting.
 */
export function boundToOperator(requestHeaders: Headers, operatorId: unknown): Headers {
  if (typeof operatorId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(operatorId))
    throw new AccountAccessError(401, "ACCOUNT_IDENTITY_CHANGED");
  const bound = new Headers(requestHeaders);
  bound.set("X-AhiBizz-Account-ID", operatorId);
  return bound;
}
