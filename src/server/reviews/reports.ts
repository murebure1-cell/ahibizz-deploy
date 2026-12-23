import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { moderationLimits } from "../../lib/moderation";
import {
  type OwnReviewReports,
  type ReviewReportItem,
  type ReviewReportPage,
  type ReviewReportReason,
  type ReviewReportState,
  reviewReportImageMinutes,
  reviewReportLimits,
  reviewReportPageSize,
  reviewReportReason,
} from "../../lib/reviews";
import { createAccountAccess } from "../auth/accounts";
import type { AuthService, CurrentAuthUser } from "../auth/service";
import { normalizeRasterImage } from "../media/normalize-image";
import { queueModerationMail } from "../moderation/mail";
import { activeInspector, moderationImage } from "../moderation/service";
import { moderationFailure, moderationTransaction } from "../moderation/transaction";
import {
  flatObject,
  ModerationError,
  moderationAccountId,
  moderationText,
  moderationUuid,
  readRule,
  refuse,
} from "../moderation/validation";
import { reviewBusinessEligibility, reviewVisibility, reviewWithProof } from "./projection";
import { hideReviewInTransaction } from "./service";
import { ReviewsAccessError } from "./validation";

/**
 * The owner's report of a review he thinks is false, and the administration's decision on it
 * (spec docs/OPOMENE-I-RECENZIJE.md section 5.8, tables of migration 0072).
 *
 * - The owner of the review's business reports a visible review once while a report of it is
 *   open: a reason, an explanation and, within an hour, one attachment. The review stays visible.
 * - The administration removes the review (the same writes as hiding it: a "hide" event with the
 *   reason its author reads and the "review-removed" e-mail), keeps it, or sends an inspector
 *   unannounced under the rules of section 5.1; the business is then decided in the queue.
 *
 * Every write is one READ COMMITTED transaction that reads the actor's role again and locks the
 * business before the report and the review. Nothing here logs a name, an address or a text.
 */
type Session = Awaited<ReturnType<ReturnType<typeof createAccountAccess>["session"]>>;

export type ReviewReportRequest = {
  reason: ReviewReportReason;
  explanation: string;
  requestId: string;
};
export function readReviewReportRequest(input: unknown): ReviewReportRequest {
  const v = flatObject(input, ["reason", "explanation", "idempotencyKey"]);
  if (!reviewReportReason(v.reason)) refuse(400, "INVALID_REQUEST");
  return {
    reason: v.reason,
    explanation: moderationText(v.explanation, reviewReportLimits.explanation),
    requestId: moderationUuid(v.idempotencyKey),
  };
}
/** The reason the author of a removed review reads: one or more lines, 2 to 500 letters. */
export function readRemoveRequest(input: unknown): { reason: string } {
  const v = flatObject(input, ["reason"]);
  return { reason: moderationText(v.reason, reviewReportLimits.decision) };
}
export function readKeepRequest(input: unknown): { note: string | null } {
  const v = flatObject(input, ["note"], []);
  if (v.note === undefined || v.note === null) return { note: null };
  return { note: moderationText(v.note, reviewReportLimits.decision) };
}
export type ReviewInspectionRequest = {
  rule: ReturnType<typeof readRule>;
  brief: string;
  inspectorId: string;
  requestId: string;
};
export function readReviewInspectionRequest(input: unknown): ReviewInspectionRequest {
  const v = flatObject(input, ["rule", "brief", "inspectorId", "idempotencyKey"]);
  return {
    rule: readRule(v.rule),
    brief: moderationText(v.brief, moderationLimits.brief),
    inspectorId: moderationAccountId(v.inspectorId),
    requestId: moderationUuid(v.idempotencyKey),
  };
}
export function readReviewReportState(value: unknown): ReviewReportState {
  if (value !== "open" && value !== "resolved") refuse(400, "INVALID_REQUEST");
  return value;
}

type ItemRow = Omit<ReviewReportItem, "createdAt" | "decidedAt"> & {
  createdAt: Date;
  decidedAt: Date | null;
};

const stateStatuses: Record<ReviewReportState, string[]> = {
  open: ["open", "inspecting"],
  resolved: ["removed", "kept"],
};

export function createReviewReports(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);

  /** A refusal from the reviews' own helpers keeps its code inside the moderation transaction. */
  async function transaction<T>(body: (client: PoolClient) => Promise<T>): Promise<T> {
    return moderationTransaction(pool, async (client) => {
      try {
        return await body(client);
      } catch (error) {
        if (error instanceof ReviewsAccessError)
          throw new ModerationError(error.status, error.code);
        throw error;
      }
    });
  }
  /** The administration, bound for a write to the operator who saw the page. */
  async function operator(client: PoolClient, current: Session, lock: "read" | "write") {
    if (lock === "write" && !current.expectedAccountId) refuse(401, "ACCOUNT_IDENTITY_CHANGED");
    return access.authority(client, current, true, lock);
  }
  async function admin<T>(
    headers: Headers,
    lock: "read" | "write",
    body: (client: PoolClient, actor: CurrentAuthUser) => Promise<T>,
  ): Promise<T> {
    const current = await access.session(headers);
    return transaction(async (client) => body(client, await operator(client, current, lock)));
  }
  /** Locks a report and its business (business first, as every other write here). */
  async function lockedReport(client: PoolClient, id: string) {
    const found = await client.query<{ business_id: string }>(
      "SELECT business_id FROM business_review_report WHERE id = $1",
      [id],
    );
    const businessId = found.rows[0]?.business_id;
    if (!businessId) refuse(404, "REPORT_NOT_FOUND");
    await client.query("SELECT 1 FROM directory_business WHERE id = $1 FOR UPDATE", [businessId]);
    const report = await client.query<{
      id: string;
      review_id: string;
      business_id: string;
      status: string;
      decision_note: string | null;
    }>(
      `SELECT id, review_id, business_id, status, decision_note FROM business_review_report
       WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!report.rows[0]) refuse(404, "REPORT_NOT_FOUND");
    return report.rows[0];
  }

  return {
    /**
     * The owner reports a review on his business. One report is open per review: a second
     * answers 409 REPORT_EXISTS with the open one's id. A retry with the same key answers the
     * report it made.
     */
    async report(headers: Headers, reviewInput: unknown, input: unknown) {
      const reviewId = moderationUuid(reviewInput);
      const request = readReviewReportRequest(input);
      const current = await access.session(headers);
      return transaction(async (client) => {
        const actor = await access.authority(client, current, false, "write");
        const earlier = await client.query<{
          id: string;
          review_id: string;
          reporter_user_id: string;
        }>(
          "SELECT id, review_id, reporter_user_id FROM business_review_report WHERE request_id = $1",
          [request.requestId],
        );
        if (earlier.rows[0]) {
          const { id, review_id, reporter_user_id } = earlier.rows[0];
          if (review_id !== reviewId || reporter_user_id !== actor.id)
            refuse(409, "IDEMPOTENCY_CONFLICT");
          return { id };
        }
        const located = await client.query<{ business_id: string }>(
          "SELECT business_id FROM business_review WHERE id = $1",
          [reviewId],
        );
        const businessId = located.rows[0]?.business_id;
        if (!businessId) refuse(404, "REVIEW_NOT_FOUND");
        const business = await client.query<{ owner: string }>(
          `SELECT owner_user_id AS owner FROM directory_business WHERE id = $1 FOR UPDATE`,
          [businessId],
        );
        if (business.rows[0]?.owner !== actor.id) refuse(403, "BUSINESS_OWNER_REQUIRED");
        // Only a review anyone can read now is reported; a hidden one is with the
        // administration already.
        const visible = await client.query(
          `SELECT 1 FROM business_review r JOIN directory_business b ON b.id = r.business_id
           JOIN auth_user o ON o.id = b.owner_user_id
           LEFT JOIN auth_user a ON a.id = r.author_user_id
           WHERE r.id = $1 AND ${reviewBusinessEligibility} AND ${reviewVisibility}
           FOR UPDATE OF r`,
          [reviewId],
        );
        if (!visible.rowCount) refuse(404, "REVIEW_NOT_FOUND");
        const active = await client.query<{ id: string }>(
          `SELECT id FROM business_review_report
           WHERE review_id = $1 AND status IN ('open','inspecting')`,
          [reviewId],
        );
        if (active.rows[0]) refuse(409, "REPORT_EXISTS", { id: active.rows[0].id });
        const id = randomUUID();
        await client.query(
          `INSERT INTO business_review_report (id, request_id, review_id, business_id,
             reporter_user_id, reason, explanation) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            id,
            request.requestId,
            reviewId,
            businessId,
            actor.id,
            request.reason,
            request.explanation,
          ],
        );
        return { id };
      });
    },

    /**
     * The reporter's one attachment, while the report is open and within an hour of it. The
     * picture is read and decoded only for the person whose open report it is.
     */
    async putImage(headers: Headers, reportInput: unknown, upload: () => Promise<Uint8Array>) {
      const id = moderationUuid(reportInput);
      const current = await access.session(headers);
      const open = async (client: PoolClient, lock: "read" | "write") => {
        const actor = await access.authority(client, current, false, lock);
        const report = await client.query<{ open: boolean; status: string }>(
          `SELECT status, created_at > now() - make_interval(mins => $3) AS open
           FROM business_review_report WHERE id = $1 AND reporter_user_id = $2 FOR UPDATE`,
          [id, actor.id, reviewReportImageMinutes],
        );
        const found = report.rows[0];
        if (!found) refuse(404, "REPORT_NOT_FOUND");
        if (found.status !== "open" || !found.open) refuse(409, "ATTACHMENT_WINDOW_CLOSED");
      };
      await transaction((client) => open(client, "read"));
      const image = await normalizeRasterImage(await upload(), moderationImage).catch(
        (error: unknown) => {
          throw moderationFailure(error);
        },
      );
      return transaction(async (client) => {
        await open(client, "write");
        const stored = await client.query(
          `INSERT INTO business_review_report_image (report_id, bytes, mime, width, height)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
          [id, image.bytes, image.mime, image.width, image.height],
        );
        if (!stored.rowCount) refuse(409, "IMAGE_EXISTS");
        return { stored: true as const };
      });
    },

    /** The owner's reports on one of his businesses: the latest report of each review. */
    async own(headers: Headers, businessInput: unknown): Promise<OwnReviewReports> {
      const businessId = moderationUuid(businessInput);
      const current = await access.session(headers);
      return transaction(async (client) => {
        const actor = await access.authority(client, current, false, "read");
        const business = await client.query<{ owner: string }>(
          "SELECT owner_user_id AS owner FROM directory_business WHERE id = $1",
          [businessId],
        );
        if (!business.rows[0]) refuse(404, "BUSINESS_NOT_FOUND");
        if (business.rows[0].owner !== actor.id) refuse(403, "BUSINESS_OWNER_REQUIRED");
        const { rows } = await client.query<OwnReviewReports["items"][number]>(
          `SELECT "reviewId", status FROM (
             SELECT DISTINCT ON (review_id) review_id AS "reviewId", status, created_at
             FROM business_review_report WHERE business_id = $1 AND reporter_user_id = $2
             ORDER BY review_id, created_at DESC, id DESC
           ) latest ORDER BY created_at DESC LIMIT 500`,
          [businessId, actor.id],
        );
        return { accountId: actor.id, items: rows };
      });
    },

    /**
     * Recenzije, screen 4: open (with an inspector out) or resolved, 30 a page; with `idInput`
     * only that one, while it is in that state.
     */
    async list(
      headers: Headers,
      stateInput: unknown,
      page: number,
      idInput: string | null = null,
    ): Promise<ReviewReportPage> {
      const state = readReviewReportState(stateInput);
      const id = idInput === null ? null : moderationUuid(idInput);
      if (!Number.isSafeInteger(page) || page < 0 || page > 9999) refuse(400, "INVALID_REQUEST");
      return admin(headers, "read", async (client, actor) => {
        const order = state === "open" ? "rr.created_at, rr.id" : "rr.decided_at DESC, rr.id DESC";
        const { rows } = await client.query<ItemRow>(
          `SELECT rr.id, rr.review_id AS "reviewId", rr.business_id AS "businessId",
             b.title AS "businessTitle", b.city, r.rating, r.body AS text,
             COALESCE(r.guest_name, a.name) AS "authorName",
             CASE WHEN r.author_user_id IS NOT NULL THEN 'member'
                  WHEN r.guest_confirmed_at IS NOT NULL THEN 'guest-confirmed'
                  ELSE 'guest-unconfirmed' END AS "authorKind",
             ${reviewWithProof} AS "withProof", r.hidden AS "reviewHidden",
             EXISTS(SELECT 1 FROM business_review_proof proof WHERE proof.review_id = r.id)
               AS "hasProof",
             rr.reason, rr.explanation,
             (SELECT count(*)::int FROM business_review_report_image x WHERE x.report_id = rr.id)
               AS images,
             rr.status, rr.created_at AS "createdAt", rr.decided_at AS "decidedAt",
             rr.decision_note AS "decisionNote",
             (SELECT json_build_object('id', i.id, 'status', i.status, 'finding', i.finding,
                       'visitedOn', to_char(i.visited_on, 'YYYY-MM-DD'))
              FROM inspection i WHERE i.review_report_id = rr.id
              ORDER BY i.assigned_at DESC, i.id DESC LIMIT 1) AS inspection
           FROM business_review_report rr
           JOIN business_review r ON r.id = rr.review_id
           JOIN directory_business b ON b.id = rr.business_id
           LEFT JOIN auth_user a ON a.id = r.author_user_id
           WHERE rr.status = ANY($1::text[]) AND ($4::uuid IS NULL OR rr.id = $4)
           ORDER BY ${order} LIMIT $2 OFFSET $3`,
          [stateStatuses[state], reviewReportPageSize + 1, page * reviewReportPageSize, id],
        );
        const counted = await client.query<{ count: number }>(
          `SELECT count(*)::int AS count FROM business_review_report
           WHERE status IN ('open','inspecting')`,
        );
        return {
          state,
          page,
          hasMore: rows.length > reviewReportPageSize,
          openCount: counted.rows[0]?.count ?? 0,
          items: rows.slice(0, reviewReportPageSize).map((row) => ({
            ...row,
            authorName: row.authorName ?? "Korisnik AhiBizza",
            createdAt: row.createdAt.toISOString(),
            decidedAt: row.decidedAt?.toISOString() ?? null,
          })),
          operatorId: actor.id,
        };
      });
    },

    /** The owner's attachment, for the administration only. */
    async image(headers: Headers, reportInput: unknown) {
      const id = moderationUuid(reportInput);
      return admin(headers, "read", async (client) => {
        const { rows } = await client.query<{ bytes: Buffer; mime: string }>(
          "SELECT bytes, mime FROM business_review_report_image WHERE report_id = $1",
          [id],
        );
        if (!rows[0]) refuse(404, "IMAGE_NOT_FOUND");
        return rows[0];
      });
    },

    /**
     * Removes the review: hidden as the administration hides one (event with the reason, e-mail
     * to the author), and the report is "removed" with that reason. A retry answers the same.
     */
    async remove(headers: Headers, reportInput: unknown, input: unknown) {
      const id = moderationUuid(reportInput);
      const { reason } = readRemoveRequest(input);
      return admin(headers, "write", async (client, actor) => {
        const report = await lockedReport(client, id);
        if (report.status === "removed") return { status: "removed" as const };
        if (report.status !== "open" && report.status !== "inspecting")
          refuse(409, "REPORT_CHANGED");
        await hideReviewInTransaction(client, actor.id, report.review_id, reason);
        await client.query(
          `UPDATE business_review_report SET status = 'removed', decision_note = $2,
             decided_by = $3, decided_at = now() WHERE id = $1`,
          [id, reason, actor.id],
        );
        return { status: "removed" as const };
      });
    },

    /** Keeps the review; the report is resolved, with an optional note for the administration. */
    async keep(headers: Headers, reportInput: unknown, input: unknown) {
      const id = moderationUuid(reportInput);
      const { note } = readKeepRequest(input);
      return admin(headers, "write", async (client, actor) => {
        const report = await lockedReport(client, id);
        if (report.status === "kept") return { status: "kept" as const };
        if (report.status !== "open" && report.status !== "inspecting")
          refuse(409, "REPORT_CHANGED");
        await client.query(
          `UPDATE business_review_report SET status = 'kept', decision_note = $2,
             decided_by = $3, decided_at = now() WHERE id = $1`,
          [id, note, actor.id],
        );
        return { status: "kept" as const };
      });
    },

    /**
     * Sends an inspector unannounced when the review reveals a rule breach (section 5.1 rules:
     * a marked, approved, confirmed inspector who does not own the business; the business not
     * removed or suspended). The report waits as "inspecting"; idempotent on the request's key.
     */
    async inspect(headers: Headers, reportInput: unknown, input: unknown) {
      const id = moderationUuid(reportInput);
      const request = readReviewInspectionRequest(input);
      return admin(headers, "write", async (client, actor) => {
        const earlier = await client.query<{ id: string; review_report_id: string | null }>(
          "SELECT id, review_report_id FROM inspection WHERE request_id = $1",
          [request.requestId],
        );
        if (earlier.rows[0]) {
          if (earlier.rows[0].review_report_id !== id) refuse(409, "IDEMPOTENCY_CONFLICT");
          return { id: earlier.rows[0].id };
        }
        const located = await client.query<{ business_id: string }>(
          "SELECT business_id FROM business_review_report WHERE id = $1",
          [id],
        );
        const businessId = located.rows[0]?.business_id;
        if (!businessId) refuse(404, "REPORT_NOT_FOUND");
        const business = await client.query<{ owner: string; suspended: boolean }>(
          `SELECT owner_user_id AS owner, suspended_at IS NOT NULL AS suspended
           FROM directory_business WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
          [businessId],
        );
        const target = business.rows[0];
        if (!target) refuse(404, "BUSINESS_NOT_FOUND");
        if (target.suspended) refuse(409, "BUSINESS_SUSPENDED");
        const inspector = await client.query(
          `SELECT 1 FROM inspector i JOIN auth_user u ON u.id = i.user_id
           WHERE i.user_id = $1 AND ${activeInspector} FOR SHARE OF u`,
          [request.inspectorId],
        );
        if (!inspector.rowCount || request.inspectorId === target.owner)
          refuse(409, "INSPECTOR_UNAVAILABLE");
        const report = await client.query(
          `UPDATE business_review_report SET status = 'inspecting'
           WHERE id = $1 AND status = 'open'`,
          [id],
        );
        if (!report.rowCount) refuse(409, "REPORT_CHANGED");
        const inspectionId = randomUUID();
        await client.query(
          `INSERT INTO inspection (id, request_id, business_id, review_report_id,
             inspector_user_id, rule, brief, assigned_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            inspectionId,
            request.requestId,
            businessId,
            id,
            request.inspectorId,
            request.rule,
            request.brief,
            actor.id,
          ],
        );
        await queueModerationMail(client, "inspection-task", request.inspectorId, {
          inspectionId,
        });
        return { id: inspectionId };
      });
    },
  };
}

export type ReviewReports = ReturnType<typeof createReviewReports>;
