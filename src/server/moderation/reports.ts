import { createHmac, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { AccountAccessError, createAccountAccess } from "../auth/accounts";
import { type AttemptRule, countAttempt } from "../auth/attempt-limit";
import type { AuthService, CurrentAuthUser } from "../auth/service";
import { publicBusinessWhere } from "../directory/read-service";
import { moderationTransaction } from "./transaction";
import { type ReportRequest, readReportRequest, refuse } from "./validation";

/**
 * A report of a business that breaks the AHI rules (spec section 5.6). Anyone may send one. A
 * member's report carries his account (the administration sees the name, an inspector never
 * does); a guest's report carries nothing about the guest at all. No e-mail is sent.
 *
 * The bounds copy the investors' applications (src/server/investment/applications.ts): a
 * member at most ten a day and one open per business; a guest by sender where the ingress guard
 * is trusted to name the client (an HMAC of it, never the value), and a ceiling for all guests
 * that counts only reports really stored.
 */
export const reportAttemptRules: { sender: AttemptRule; everyone: AttemptRule } = {
  sender: { windowSeconds: 60 * 60, max: 5 },
  everyone: { windowSeconds: 24 * 60 * 60, max: 100 },
};
export const memberReportsPerDay = 10;

export type ReportSubmission =
  | { sent: true }
  | { sent: false; retryAfter: number; bound: "sender" | "everyone" };

async function reportable(client: PoolClient, businessId: string) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
     WHERE b.id = $1 AND ${publicBusinessWhere} FOR SHARE OF b`,
    [businessId],
  );
  if (!rowCount) refuse(404, "REPORT_TARGET_UNAVAILABLE");
}

export function createBusinessReports(
  auth: AuthService,
  pool: Pool,
  options: { secret: string; now?: () => number },
) {
  const access = createAccountAccess(auth);
  const hmac = (value: string) => createHmac("sha256", options.secret).update(value).digest("hex");

  /** The signed-in member, or null for a guest (no session, or one that may not act). */
  async function member(headers: Headers) {
    if (!headers.get("cookie")) return null;
    try {
      return await access.session(headers);
    } catch (error) {
      if (error instanceof AccountAccessError && error.status < 500) return null;
      throw error;
    }
  }

  async function asMember(
    current: NonNullable<Awaited<ReturnType<typeof member>>>,
    report: ReportRequest,
  ): Promise<ReportSubmission | null> {
    return moderationTransaction(pool, async (client) => {
      let actor: CurrentAuthUser;
      try {
        actor = await access.authority(client, current, false, "read");
      } catch (error) {
        // A pending or suspended account reports as a guest would: anonymously.
        if (error instanceof AccountAccessError && error.status < 500) return null;
        throw error;
      }
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        `business-report:${actor.id}`,
      ]);
      const open = await client.query(
        `SELECT 1 FROM business_report WHERE business_id = $1 AND reporter_user_id = $2
           AND status IN ('open','inspecting')`,
        [report.businessId, actor.id],
      );
      if (open.rowCount) return { sent: true };
      const today = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM business_report
         WHERE reporter_user_id = $1 AND created_at > now() - interval '1 day'`,
        [actor.id],
      );
      if ((today.rows[0]?.count ?? 0) >= memberReportsPerDay) refuse(429, "RATE_LIMITED");
      await reportable(client, report.businessId);
      await client.query(
        `INSERT INTO business_report (id, business_id, rule, details, reporter_user_id, from_guest)
         VALUES ($1, $2, $3, $4, $5, false)`,
        [randomUUID(), report.businessId, report.rule, report.details, actor.id],
      );
      return { sent: true };
    });
  }

  return {
    async submit(
      headers: Headers,
      input: unknown,
      sender: string | null = null,
    ): Promise<ReportSubmission> {
      const report = readReportRequest(input);
      const current = await member(headers);
      if (current) {
        const sent = await asMember(current, report);
        if (sent) return sent;
      }
      if (sender && sender.length <= 64) {
        const decision = await countAttempt(
          pool,
          `business-report:sender:${hmac(sender)}`,
          reportAttemptRules.sender,
          options.now,
        );
        if (!decision.allowed)
          return { sent: false, retryAfter: decision.retryAfter, bound: "sender" };
      }
      return moderationTransaction(pool, async (client): Promise<ReportSubmission> => {
        await reportable(client, report.businessId);
        // Counted only when a row is about to be stored; the count is kept either way.
        const room = await countAttempt(
          client,
          "business-report:everyone",
          reportAttemptRules.everyone,
          options.now,
        );
        if (!room.allowed) return { sent: false, retryAfter: room.retryAfter, bound: "everyone" };
        await client.query(
          `INSERT INTO business_report (id, business_id, rule, details, from_guest)
           VALUES ($1, $2, $3, $4, true)`,
          [randomUUID(), report.businessId, report.rule, report.details],
        );
        return { sent: true };
      });
    },
  };
}

export type BusinessReports = ReturnType<typeof createBusinessReports>;
