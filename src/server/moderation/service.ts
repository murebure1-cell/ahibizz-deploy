import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { businessMediaUrl, readBusinessMediaSummary } from "../../lib/business-media";
import {
  type AccountWarnings,
  type InspectorAccount,
  type InspectorChoice,
  type InspectorEntry,
  type ModerationQueue,
  moderationPageSize,
  type QueueItem,
  type QueueReviewReport,
  type QueueState,
  type WarningBusinesses,
  type WarningDraft,
  type WarningResult,
  type WarningSummary,
  warningLimit,
} from "../../lib/moderation";
import { isPackageId } from "../../lib/packages";
import { createAccountAccess, suspendAccountInTransaction } from "../auth/accounts";
import type { AuthService, CurrentAuthUser } from "../auth/service";
import { businessMediaProjection } from "../business-media/service";
import { normalizeRasterImage } from "../media/normalize-image";
import { queueModerationMail } from "./mail";
import { moderationTransaction } from "./transaction";
import {
  moderationAccountId,
  moderationUuid,
  readAreas,
  readCity,
  readInspectionRequest,
  readQueueState,
  readSuspensionRequest,
  readWarningRequest,
  refuse,
} from "./validation";

/**
 * The administration's side of warnings and inspection (spec section 5.1). Only `role='owner'`
 * reaches it; role and ownership are read again inside every transaction, the business row is
 * locked before a decision about it, and a write is bound to the operator who saw the page
 * (X-AhiBizz-Account-ID). Nothing here writes a name, an address or a text to a log.
 */
export const warningImageHours = 24;
export const moderationImage = {
  width: 1600,
  height: 1200,
  fit: "inside",
  withoutEnlargement: true,
} as const;

type Session = Awaited<ReturnType<ReturnType<typeof createAccountAccess>["session"]>>;

const iso = (value: Date | null) => value?.toISOString() ?? null;

/** The logo, else the cover, as the public profile shows it; none when the business has neither. */
function businessPhoto(id: string, media: unknown): string | null {
  try {
    const summary = readBusinessMediaSummary(media);
    const asset = summary.logo ?? summary.cover;
    return asset ? businessMediaUrl(id, asset) : null;
  } catch {
    return null;
  }
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toUpperCase() ?? "")
    .join("");
}

type QueueRow = {
  type: "report" | "inspection" | "review-report";
  id: string;
  businessId: string;
  businessTitle: string;
  city: string | null;
  rule: QueueItem["rule"];
  details: string | null;
  brief: string | null;
  fromGuest: boolean | null;
  reporterName: string | null;
  status: string;
  at: Date;
  decidedAt: Date | null;
  inspectorName: string | null;
  reportId: string | null;
  finding: "confirmed" | "all_fine" | null;
  observed: string | null;
  visitedOn: string | null;
  reportedAt: Date | null;
  images: number;
  reason: string | null;
};
function queueItem(row: QueueRow): QueueItem {
  const base = {
    id: row.id,
    businessId: row.businessId,
    businessTitle: row.businessTitle,
    city: row.city,
    rule: row.rule,
  };
  // An owner's report of a review: read-only here, decided on its own screen.
  if (row.type === "review-report")
    return {
      type: "review-report",
      ...base,
      rule: "false_review",
      reason: row.reason as QueueReviewReport["reason"],
      explanation: row.details ?? "",
      status: "open",
      createdAt: row.at.toISOString(),
    };
  if (row.type === "report")
    return {
      type: "report",
      ...base,
      details: row.details ?? "",
      fromGuest: row.fromGuest === true,
      reporterName: row.reporterName,
      status: row.status as "open",
      createdAt: row.at.toISOString(),
      decidedAt: iso(row.decidedAt),
    };
  return {
    type: "inspection",
    ...base,
    brief: row.brief ?? "",
    status: row.status as "assigned",
    inspectorName: row.inspectorName ?? "",
    reportId: row.reportId,
    assignedAt: row.at.toISOString(),
    finding: row.finding,
    observed: row.observed,
    visitedOn: row.visitedOn,
    reportedAt: iso(row.reportedAt),
    images: row.images,
    decidedAt: iso(row.decidedAt),
  };
}

const queueStates: Record<
  QueueState,
  { reports: string[]; inspections: string[]; reviewReports: string[] }
> = {
  open: { reports: ["open"], inspections: ["assigned", "reported"], reviewReports: ["open"] },
  // A review report is decided on its own screen and is listed there once resolved.
  resolved: {
    reports: ["warned", "dismissed"],
    inspections: ["warned", "closed", "cancelled"],
    reviewReports: [],
  },
};

/**
 * Izdate opomene (owner, 2026-12-11): a warning as the list shows it, with its business, the
 * business's count and the owner it was given to (no name once that account is erased).
 */
export type IssuedWarning = WarningSummary & {
  businessId: string;
  businessTitle: string;
  city: string | null;
  suspended: boolean;
  count: number;
  ownerId: string;
  ownerName: string | null;
};
export type IssuedWarnings = {
  page: number;
  hasMore: boolean;
  query: string | null;
  items: IssuedWarning[];
};
/** The list's search: a business's title or its owner's name, at most 80 characters. */
export function issuedWarningsQuery(input: unknown): string | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== "string") refuse(400, "INVALID_REQUEST");
  const text = input.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (text.length > 80) refuse(400, "INVALID_REQUEST");
  return text || null;
}
/** A LIKE pattern that finds the text anywhere, with its own %, _ and \ taken literally. */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, "\\$&")}%`;
}

/** An inspector who may get a task now: marked, approved, confirmed, not erased. */
export const activeInspector = `u.approval = 'approved' AND u."emailVerified" AND u.erased_at IS NULL
  AND u.role = 'member' AND u.account_kind = 'personal'`;

export function createModerationService(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);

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
    return moderationTransaction(pool, async (client) =>
      body(client, await operator(client, current, lock)),
    );
  }
  /** Reports (of a business or of a review) whose inspector was called off wait again. */
  async function reopenReports(client: PoolClient, inspectionWhere: string, values: unknown[]) {
    await client.query(
      `UPDATE business_report SET status = 'open' WHERE status = 'inspecting' AND id IN
         (SELECT report_id FROM inspection WHERE ${inspectionWhere} AND report_id IS NOT NULL)`,
      values,
    );
    await client.query(
      `UPDATE business_review_report SET status = 'open' WHERE status = 'inspecting' AND id IN
         (SELECT review_report_id FROM inspection
          WHERE ${inspectionWhere} AND review_report_id IS NOT NULL)`,
      values,
    );
  }

  return {
    /** Screen 4: open reports and inspections, or the resolved ones. */
    async queue(headers: Headers, stateInput: unknown, page: number): Promise<ModerationQueue> {
      const state = readQueueState(stateInput);
      if (!Number.isSafeInteger(page) || page < 0 || page > 9999) refuse(400, "INVALID_REQUEST");
      return admin(headers, "read", async (client, actor) => {
        const { reports, inspections, reviewReports } = queueStates[state];
        const order = state === "open" ? "at, id" : 'COALESCE("decidedAt", at) DESC, id DESC';
        const { rows } = await client.query<QueueRow>(
          `SELECT * FROM (
             SELECT 'report' AS type, r.id, r.business_id AS "businessId", b.title AS "businessTitle",
               b.city, r.rule, r.details, NULL::text AS brief, r.from_guest AS "fromGuest",
               CASE WHEN ru.erased_at IS NULL THEN ru.name END AS "reporterName", r.status,
               r.created_at AS at, r.decided_at AS "decidedAt", NULL::text AS "inspectorName",
               NULL::uuid AS "reportId", NULL::text AS finding, NULL::text AS observed,
               NULL::text AS "visitedOn", NULL::timestamptz AS "reportedAt", 0 AS images,
               NULL::text AS reason
             FROM business_report r JOIN directory_business b ON b.id = r.business_id
             LEFT JOIN auth_user ru ON ru.id = r.reporter_user_id
             WHERE r.status = ANY($1::text[])
             UNION ALL
             SELECT 'inspection', i.id, i.business_id, b.title, b.city, i.rule, NULL, i.brief, NULL,
               NULL, i.status, i.assigned_at, i.decided_at, iu.name, i.report_id, i.finding,
               i.observed, to_char(i.visited_on, 'YYYY-MM-DD'), i.reported_at,
               (SELECT count(*)::int FROM inspection_image x WHERE x.inspection_id = i.id), NULL
             FROM inspection i JOIN directory_business b ON b.id = i.business_id
             JOIN auth_user iu ON iu.id = i.inspector_user_id
             WHERE i.status = ANY($2::text[])
             UNION ALL
             SELECT 'review-report', rr.id, rr.business_id, b.title, b.city, 'false_review',
               rr.explanation, NULL, NULL, NULL, rr.status, rr.created_at, rr.decided_at, NULL,
               NULL, NULL, NULL, NULL, NULL, 0, rr.reason
             FROM business_review_report rr JOIN directory_business b ON b.id = rr.business_id
             WHERE rr.status = ANY($5::text[])
           ) items ORDER BY ${order} LIMIT $3 OFFSET $4`,
          [reports, inspections, moderationPageSize + 1, page * moderationPageSize, reviewReports],
        );
        const counted = await client.query<{ count: number }>(
          `SELECT ((SELECT count(*) FROM business_report WHERE status = 'open')
                 + (SELECT count(*) FROM inspection WHERE status IN ('assigned','reported'))
                 + (SELECT count(*) FROM business_review_report WHERE status = 'open'))::int AS count`,
        );
        return {
          state,
          page,
          hasMore: rows.length > moderationPageSize,
          openCount: counted.rows[0]?.count ?? 0,
          items: rows.slice(0, moderationPageSize).map(queueItem),
          operatorId: actor.id,
        };
      });
    },

    /** A report the administration does not follow up: open → dismissed. */
    async dismissReport(headers: Headers, idInput: unknown) {
      const id = moderationUuid(idInput);
      return admin(headers, "write", async (client, actor) => {
        const changed = await client.query(
          `UPDATE business_report SET status = 'dismissed', decided_by = $2, decided_at = now()
           WHERE id = $1 AND status = 'open'`,
          [id, actor.id],
        );
        if (changed.rowCount) return { dismissed: true };
        const state = await client.query<{ status: string }>(
          "SELECT status FROM business_report WHERE id = $1",
          [id],
        );
        if (!state.rows[0]) refuse(404, "REPORT_NOT_FOUND");
        // A retry after a lost answer is not an error.
        if (state.rows[0].status === "dismissed") return { dismissed: true };
        return refuse(409, "REPORT_CHANGED");
      });
    },

    /** Inspectors who can take a task now, those covering the business's city first. */
    async inspectors(headers: Headers, cityInput: string | null): Promise<InspectorChoice[]> {
      const city = readCity(cityInput);
      return admin(headers, "read", async (client) => {
        const { rows } = await client.query<InspectorChoice>(
          `SELECT u.id, u.name,
             COALESCE(array_agg(a.area ORDER BY lower(a.area)) FILTER (WHERE a.area IS NOT NULL),
                      '{}') AS areas,
             COALESCE(bool_or(lower(a.area) = lower($1)), false) AS matches
           FROM inspector i JOIN auth_user u ON u.id = i.user_id
           LEFT JOIN inspector_area a ON a.user_id = i.user_id
           WHERE ${activeInspector}
           GROUP BY u.id, u.name ORDER BY matches DESC, u.name, u.id LIMIT 500`,
          [city],
        );
        return rows;
      });
    },

    /** Screen 7: every marked inspector, also one who cannot take a task right now. */
    async inspectorList(headers: Headers): Promise<InspectorEntry[]> {
      return admin(headers, "read", async (client) => {
        const { rows } = await client.query<InspectorEntry>(
          `SELECT u.id, u.name,
             COALESCE(array_agg(a.area ORDER BY lower(a.area)) FILTER (WHERE a.area IS NOT NULL),
                      '{}') AS areas,
             (${activeInspector}) AS active
           FROM inspector i JOIN auth_user u ON u.id = i.user_id
           LEFT JOIN inspector_area a ON a.user_id = i.user_id
           GROUP BY u.id ORDER BY u.name, u.id LIMIT 500`,
        );
        return rows;
      });
    },

    /** Marks an approved, confirmed personal member as "Inspektor", or replaces his areas. */
    async markInspector(headers: Headers, userInput: unknown, areasInput: unknown) {
      const userId = moderationAccountId(userInput);
      const areas = readAreas(areasInput);
      return admin(headers, "write", async (client, actor) => {
        const target = await client.query(
          `SELECT 1 FROM auth_user u WHERE u.id = $1 AND ${activeInspector} FOR UPDATE`,
          [userId],
        );
        if (!target.rowCount || userId === actor.id) refuse(409, "INSPECTOR_ACCOUNT_INVALID");
        await client.query(
          `INSERT INTO inspector (user_id, marked_by) VALUES ($1, $2)
           ON CONFLICT (user_id) DO UPDATE SET updated_at = now()`,
          [userId, actor.id],
        );
        await client.query("DELETE FROM inspector_area WHERE user_id = $1", [userId]);
        await client.query(
          "INSERT INTO inspector_area (user_id, area) SELECT $1, unnest($2::text[])",
          [userId, areas],
        );
        return { id: userId, areas };
      });
    },

    /** Removes the mark; open tasks are cancelled and their reports wait again. */
    async unmarkInspector(headers: Headers, userInput: unknown) {
      const userId = moderationAccountId(userInput);
      return admin(headers, "write", async (client, actor) => {
        const marked = await client.query("SELECT 1 FROM inspector WHERE user_id = $1 FOR UPDATE", [
          userId,
        ]);
        if (!marked.rowCount) return { removed: true };
        await reopenReports(client, "inspector_user_id = $1 AND status = 'assigned'", [userId]);
        await client.query(
          `UPDATE inspection SET status = 'cancelled', decided_by = $2, decided_at = now()
           WHERE inspector_user_id = $1 AND status = 'assigned'`,
          [userId, actor.id],
        );
        await client.query("DELETE FROM inspector WHERE user_id = $1", [userId]);
        return { removed: true };
      });
    },

    /** Sends an inspector, unannounced. Idempotent on the request's key. */
    async sendInspector(headers: Headers, input: unknown) {
      const request = readInspectionRequest(input);
      return admin(headers, "write", async (client, actor) => {
        const earlier = await client.query<{ id: string; business_id: string }>(
          "SELECT id, business_id FROM inspection WHERE request_id = $1",
          [request.requestId],
        );
        if (earlier.rows[0]) {
          if (earlier.rows[0].business_id !== request.businessId)
            refuse(409, "IDEMPOTENCY_CONFLICT");
          return { id: earlier.rows[0].id };
        }
        const business = await client.query<{ owner: string; suspended: boolean }>(
          `SELECT owner_user_id AS owner, suspended_at IS NOT NULL AS suspended
           FROM directory_business WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
          [request.businessId],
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
        if (request.reportId) {
          const report = await client.query(
            `UPDATE business_report SET status = 'inspecting'
             WHERE id = $1 AND business_id = $2 AND status = 'open'`,
            [request.reportId, request.businessId],
          );
          if (!report.rowCount) refuse(409, "REPORT_CHANGED");
        }
        const id = randomUUID();
        await client.query(
          `INSERT INTO inspection (id, request_id, business_id, report_id, inspector_user_id, rule,
             brief, assigned_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            request.requestId,
            request.businessId,
            request.reportId,
            request.inspectorId,
            request.rule,
            request.brief,
            actor.id,
          ],
        );
        await queueModerationMail(client, "inspection-task", request.inspectorId, {
          inspectionId: id,
        });
        return { id };
      });
    },

    /** assigned → cancelled; its report waits again. */
    async cancelInspection(headers: Headers, idInput: unknown) {
      const id = moderationUuid(idInput);
      return admin(headers, "write", async (client, actor) => {
        const row = await client.query<{ status: string }>(
          "SELECT status FROM inspection WHERE id = $1 FOR UPDATE",
          [id],
        );
        const status = row.rows[0]?.status;
        if (!status) refuse(404, "INSPECTION_NOT_FOUND");
        if (status === "cancelled") return { status };
        if (status !== "assigned") refuse(409, "TASK_CHANGED");
        await reopenReports(client, "id = $1", [id]);
        await client.query(
          `UPDATE inspection SET status = 'cancelled', decided_by = $2, decided_at = now()
           WHERE id = $1`,
          [id, actor.id],
        );
        return { status: "cancelled" };
      });
    },

    /** reported → closed without a warning; its report is dismissed. */
    async closeInspection(headers: Headers, idInput: unknown) {
      const id = moderationUuid(idInput);
      return admin(headers, "write", async (client, actor) => {
        const row = await client.query<{ status: string; report_id: string | null }>(
          "SELECT status, report_id FROM inspection WHERE id = $1 FOR UPDATE",
          [id],
        );
        const found = row.rows[0];
        if (!found) refuse(404, "INSPECTION_NOT_FOUND");
        if (found.status === "closed") return { status: "closed" };
        if (found.status !== "reported") refuse(409, "TASK_CHANGED");
        await client.query(
          `UPDATE inspection SET status = 'closed', decided_by = $2, decided_at = now()
           WHERE id = $1`,
          [id, actor.id],
        );
        if (found.report_id)
          await client.query(
            `UPDATE business_report SET status = 'dismissed', decided_by = $2, decided_at = now()
             WHERE id = $1 AND status IN ('open','inspecting')`,
            [found.report_id, actor.id],
          );
        return { status: "closed" };
      });
    },

    /**
     * Screen 1: the account and the warnings of each of its businesses, with the slots of each
     * warning's evidence photos. The e-mail and the membership (owner, 2026-12-11) are read for
     * the administration alone; an account the memberships do not limit has none.
     */
    async account(headers: Headers, userInput: unknown): Promise<AccountWarnings> {
      const userId = moderationAccountId(userInput);
      return admin(headers, "read", async (client, actor) => {
        const user = await client.query<{
          id: string;
          name: string;
          email: string;
          approval: string;
          membership: string | null;
        }>(
          `SELECT u.id, u.name, u.email, u.approval,
             CASE WHEN u.role = 'owner' OR COALESCE(u.founder, false)
                    OR u.account_kind = 'administration' THEN NULL
               ELSE COALESCE((SELECT p.package FROM account_package p WHERE p.user_id = u.id),
                 'basic') END AS membership
           FROM auth_user u WHERE u.id = $1 AND u.erased_at IS NULL`,
          [userId],
        );
        const found = user.rows[0];
        if (!found) refuse(404, "ACCOUNT_NOT_FOUND");
        const { rows } = await client.query<AccountWarnings["businesses"][number]>(
          `SELECT b.id, b.title, b.city, b.suspended_at IS NOT NULL AS suspended,
             (SELECT count(*)::int FROM business_warning w WHERE w.business_id = b.id) AS count,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('id', w.id, 'sequence', w.sequence,
                 'rule', w.rule, 'finding', w.finding, 'source', w.source, 'issuedAt', w.issued_at,
                 'images', COALESCE((SELECT jsonb_agg(x.slot ORDER BY x.slot)
                   FROM business_warning_image x WHERE x.warning_id = w.id), '[]'::jsonb))
                 ORDER BY w.sequence) FROM business_warning w WHERE w.business_id = b.id),
               '[]'::jsonb) AS warnings
           FROM directory_business b WHERE b.owner_user_id = $1 AND b.deleted_at IS NULL
           ORDER BY b.created_at, b.id LIMIT 500`,
          [userId],
        );
        return {
          id: found.id,
          name: found.name,
          initials: initials(found.name),
          email: found.email,
          membership: isPackageId(found.membership) ? found.membership : null,
          approval: found.approval as AccountWarnings["approval"],
          businesses: rows.map((row) => ({
            ...row,
            warnings: row.warnings.map((warning) => ({
              ...warning,
              issuedAt: new Date(warning.issuedAt).toISOString(),
            })),
          })),
          operatorId: actor.id,
        };
      });
    },

    /**
     * Izdate opomene: every warning given, newest first, a page at a time. Only reads
     * business_warning with its business and owner; the administration alone reaches it.
     */
    async issued(headers: Headers, page: number, queryInput: unknown): Promise<IssuedWarnings> {
      if (!Number.isSafeInteger(page) || page < 0 || page > 9999) refuse(400, "INVALID_REQUEST");
      const query = issuedWarningsQuery(queryInput);
      return admin(headers, "read", async (client) => {
        const { rows } = await client.query<Omit<IssuedWarning, "issuedAt"> & { issuedAt: Date }>(
          `SELECT w.id, w.sequence, w.rule, w.finding, w.source, w.issued_at AS "issuedAt",
             b.id AS "businessId", b.title AS "businessTitle", b.city,
             b.suspended_at IS NOT NULL AS suspended,
             (SELECT count(*)::int FROM business_warning x WHERE x.business_id = b.id) AS count,
             w.owner_user_id AS "ownerId",
             CASE WHEN u.erased_at IS NULL THEN u.name END AS "ownerName"
           FROM business_warning w
           JOIN directory_business b ON b.id = w.business_id
           JOIN auth_user u ON u.id = w.owner_user_id
           WHERE $3::text IS NULL OR b.title ILIKE $3
             OR (u.erased_at IS NULL AND u.name ILIKE $3)
           ORDER BY w.issued_at DESC, w.id DESC LIMIT $1 OFFSET $2`,
          [moderationPageSize + 1, page * moderationPageSize, query && containsPattern(query)],
        );
        return {
          page,
          hasMore: rows.length > moderationPageSize,
          query,
          items: rows.slice(0, moderationPageSize).map((row) => ({
            ...row,
            issuedAt: row.issuedAt.toISOString(),
          })),
        };
      });
    },

    /**
     * "Nova opomena" without a business (owner, 2026-12-11, "DA"): the published businesses the
     * administration may warn, a page at a time, with the owner's name and the count to three,
     * found by title, city or owner's name. Only reads; an administration account's business
     * takes no warning and is left out.
     */
    async warningBusinesses(
      headers: Headers,
      page: number,
      queryInput: unknown,
    ): Promise<WarningBusinesses> {
      if (!Number.isSafeInteger(page) || page < 0 || page > 9999) refuse(400, "INVALID_REQUEST");
      const query = issuedWarningsQuery(queryInput);
      return admin(headers, "read", async (client) => {
        const { rows } = await client.query<{
          id: string;
          title: string;
          city: string | null;
          media: unknown;
          ownerId: string;
          ownerName: string | null;
          count: number;
        }>(
          `SELECT b.id, b.title, NULLIF(btrim(b.city), '') AS city, ${businessMediaProjection} AS media,
             b.owner_user_id AS "ownerId",
             CASE WHEN u.erased_at IS NULL THEN u.name END AS "ownerName",
             (SELECT count(*)::int FROM business_warning w WHERE w.business_id = b.id) AS count
           FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
           WHERE b.status = 'published' AND b.deleted_at IS NULL AND b.suspended_at IS NULL
             AND u.role <> 'owner'
             AND ($3::text IS NULL OR b.title ILIKE $3 OR b.city ILIKE $3
               OR (u.erased_at IS NULL AND u.name ILIKE $3))
           ORDER BY lower(b.title), b.id LIMIT $1 OFFSET $2`,
          [moderationPageSize + 1, page * moderationPageSize, query && containsPattern(query)],
        );
        return {
          page,
          hasMore: rows.length > moderationPageSize,
          query,
          items: rows.slice(0, moderationPageSize).map(({ media, ...row }) => ({
            ...row,
            photo: businessPhoto(row.id, media),
          })),
        };
      });
    },

    /**
     * Gives a warning (screens 2 and 3). The third one suspends the business, which the
     * database does in the same transaction; the caller must have confirmed that first.
     */
    async warn(headers: Headers, input: unknown): Promise<WarningResult> {
      const request = readWarningRequest(input);
      return admin(headers, "write", async (client, actor) => {
        const earlier = await client.query<{ id: string; sequence: number; business_id: string }>(
          "SELECT id, sequence, business_id FROM business_warning WHERE request_id = $1",
          [request.requestId],
        );
        if (earlier.rows[0]) {
          if (earlier.rows[0].business_id !== request.businessId)
            refuse(409, "IDEMPOTENCY_CONFLICT");
          const { id, sequence } = earlier.rows[0];
          return { id, sequence, suspended: sequence === warningLimit };
        }
        const business = await client.query<{
          owner: string;
          role: string;
          suspended: boolean;
        }>(
          `SELECT b.owner_user_id AS owner, u.role, b.suspended_at IS NOT NULL AS suspended
           FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
           WHERE b.id = $1 AND b.deleted_at IS NULL FOR UPDATE OF b`,
          [request.businessId],
        );
        const target = business.rows[0];
        if (!target) refuse(404, "BUSINESS_NOT_FOUND");
        if (target.suspended) refuse(409, "BUSINESS_SUSPENDED");
        if (target.role === "owner") refuse(403, "ADMINISTRATION_BUSINESS");
        const counted = await client.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM business_warning WHERE business_id = $1",
          [request.businessId],
        );
        const sequence = (counted.rows[0]?.count ?? 0) + 1;
        if (sequence > warningLimit) refuse(409, "BUSINESS_SUSPENDED");
        if (sequence === warningLimit && !request.confirmSuspension)
          refuse(409, "SUSPENSION_CONFIRMATION_REQUIRED", { sequence });
        let reportId = request.reportId;
        if (request.inspectionId) {
          const inspection = await client.query<{ report_id: string | null }>(
            `SELECT report_id FROM inspection WHERE id = $1 AND business_id = $2
               AND status = 'reported' AND finding = 'confirmed' FOR UPDATE`,
            [request.inspectionId, request.businessId],
          );
          if (!inspection.rows[0]) refuse(409, "TASK_CHANGED");
          const linked = inspection.rows[0].report_id;
          if (reportId && linked && reportId !== linked) refuse(400, "INVALID_REQUEST");
          reportId = reportId ?? linked;
        } else if (reportId) {
          const report = await client.query(
            `SELECT 1 FROM business_report WHERE id = $1 AND business_id = $2 AND status = 'open'
             FOR UPDATE`,
            [reportId, request.businessId],
          );
          if (!report.rowCount) refuse(409, "REPORT_CHANGED");
        }
        const id = randomUUID();
        await client.query(
          `INSERT INTO business_warning (id, request_id, business_id, owner_user_id, sequence, rule,
             finding, source, inspection_id, report_id, issued_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            id,
            request.requestId,
            request.businessId,
            target.owner,
            sequence,
            request.rule,
            request.finding,
            request.source,
            request.inspectionId,
            reportId,
            actor.id,
          ],
        );
        // The warning guard wants the inspection still "reported" at insert time.
        if (request.inspectionId)
          await client.query(
            `UPDATE inspection SET status = 'warned', decided_by = $2, decided_at = now()
             WHERE id = $1`,
            [request.inspectionId, actor.id],
          );
        if (reportId)
          await client.query(
            `UPDATE business_report SET status = 'warned', decided_by = $2, decided_at = now()
             WHERE id = $1 AND status IN ('open','inspecting')`,
            [reportId, actor.id],
          );
        const suspended = sequence === warningLimit;
        await queueModerationMail(
          client,
          suspended ? "business-suspension" : "warning",
          target.owner,
          { warningId: id },
        );
        return { id, sequence, suspended };
      });
    },

    /** A photo of the evidence, within a day of the warning; once per slot. */
    async putWarningImage(headers: Headers, idInput: unknown, slot: number, bytes: Uint8Array) {
      const id = moderationUuid(idInput);
      const image = await normalizeRasterImage(bytes, moderationImage);
      return admin(headers, "write", async (client) => {
        const warning = await client.query<{ open: boolean }>(
          `SELECT issued_at > now() - make_interval(hours => $2) AS open
           FROM business_warning WHERE id = $1`,
          [id, warningImageHours],
        );
        if (!warning.rows[0]) refuse(404, "WARNING_NOT_FOUND");
        if (!warning.rows[0].open) refuse(409, "IMAGE_WINDOW_CLOSED");
        const stored = await client.query(
          `INSERT INTO business_warning_image (warning_id, slot, bytes, mime, width, height)
           VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
          [id, slot, image.bytes, image.mime, image.width, image.height],
        );
        if (!stored.rowCount) refuse(409, "IMAGE_EXISTS");
        return { slot };
      });
    },

    /** An evidence photo of an inspection or a warning, for the administration only. */
    async image(headers: Headers, kind: "inspection" | "warning", idInput: unknown, slot: number) {
      const id = moderationUuid(idInput);
      return admin(headers, "read", async (client) => {
        const { rows } = await client.query<{ bytes: Buffer; mime: string }>(
          kind === "inspection"
            ? "SELECT bytes, mime FROM inspection_image WHERE inspection_id = $1 AND slot = $2"
            : "SELECT bytes, mime FROM business_warning_image WHERE warning_id = $1 AND slot = $2",
          [id, slot],
        );
        if (!rows[0]) refuse(404, "IMAGE_NOT_FOUND");
        return rows[0];
      });
    },

    /** The account a warning was given to, for the link from the support queue (5.5). */
    async warningOwner(headers: Headers, idInput: unknown): Promise<string> {
      const id = moderationUuid(idInput);
      return admin(headers, "read", async (client) => {
        const { rows } = await client.query<{ owner: string }>(
          "SELECT owner_user_id AS owner FROM business_warning WHERE id = $1",
          [id],
        );
        if (!rows[0]) refuse(404, "WARNING_NOT_FOUND");
        return rows[0].owner;
      });
    },

    /**
     * Screen 2's page: the business and its count, and the inspection or report the warning
     * follows when one is named. One that belongs to another business is not found.
     */
    async warningDraft(
      headers: Headers,
      input: { business: unknown; inspection?: unknown; report?: unknown },
    ): Promise<WarningDraft> {
      const businessId = moderationUuid(input.business);
      const inspectionId = input.inspection === undefined ? null : moderationUuid(input.inspection);
      const reportId = input.report === undefined ? null : moderationUuid(input.report);
      return admin(headers, "read", async (client, actor) => {
        const business = await client.query<WarningDraft["business"]>(
          `SELECT b.id, b.title, b.city, b.owner_user_id AS "ownerId",
             CASE WHEN u.erased_at IS NULL THEN u.name END AS "ownerName",
             b.suspended_at IS NOT NULL AS suspended,
             (SELECT count(*)::int FROM business_warning w WHERE w.business_id = b.id) AS count
           FROM directory_business b JOIN auth_user u ON u.id = b.owner_user_id
           WHERE b.id = $1 AND b.deleted_at IS NULL`,
          [businessId],
        );
        if (!business.rows[0]) refuse(404, "BUSINESS_NOT_FOUND");
        let inspection: WarningDraft["inspection"] = null;
        if (inspectionId) {
          const { rows } = await client.query<NonNullable<WarningDraft["inspection"]>>(
            `SELECT i.id, i.rule, i.status, i.finding, i.observed,
               to_char(i.visited_on, 'YYYY-MM-DD') AS "visitedOn",
               COALESCE((SELECT array_agg(x.slot::int ORDER BY x.slot) FROM inspection_image x
                         WHERE x.inspection_id = i.id), '{}') AS images
             FROM inspection i WHERE i.id = $1 AND i.business_id = $2`,
            [inspectionId, businessId],
          );
          if (!rows[0]) refuse(404, "TASK_NOT_FOUND");
          inspection = rows[0];
        }
        let report: WarningDraft["report"] = null;
        if (reportId) {
          const { rows } = await client.query<NonNullable<WarningDraft["report"]>>(
            `SELECT id, rule, details, status FROM business_report
             WHERE id = $1 AND business_id = $2`,
            [reportId, businessId],
          );
          if (!rows[0]) refuse(404, "REPORT_NOT_FOUND");
          report = rows[0];
        }
        return { operatorId: actor.id, business: business.rows[0], inspection, report };
      });
    },

    /** Screen 7 for one account: whether it can carry the mark, and the mark with its areas. */
    async inspectorAccount(headers: Headers, userInput: unknown): Promise<InspectorAccount> {
      const userId = moderationAccountId(userInput);
      return admin(headers, "read", async (client, actor) => {
        const { rows } = await client.query<{
          id: string;
          name: string;
          eligible: boolean;
          marked: boolean;
          areas: string[];
        }>(
          `SELECT u.id, u.name, (${activeInspector}) AS eligible,
             EXISTS (SELECT 1 FROM inspector i WHERE i.user_id = u.id) AS marked,
             COALESCE((SELECT array_agg(a.area ORDER BY lower(a.area)) FROM inspector_area a
                       WHERE a.user_id = u.id), '{}') AS areas
           FROM auth_user u WHERE u.id = $1 AND u.erased_at IS NULL`,
          [userId],
        );
        const found = rows[0];
        if (!found) refuse(404, "ACCOUNT_NOT_FOUND");
        return {
          ...found,
          eligible: found.eligible && found.id !== actor.id,
          initials: initials(found.name),
          operatorId: actor.id,
        };
      });
    },

    /** Suspends the whole account: a separate, manual action with a reason the person reads. */
    async suspendAccount(headers: Headers, userInput: unknown, input: unknown) {
      const userId = moderationAccountId(userInput);
      const request = readSuspensionRequest(input);
      return admin(headers, "write", async (client, actor) => {
        const earlier = await client.query<{ user_id: string }>(
          "SELECT user_id FROM account_suspension WHERE request_id = $1",
          [request.requestId],
        );
        if (earlier.rows[0]) {
          if (earlier.rows[0].user_id !== userId) refuse(409, "IDEMPOTENCY_CONFLICT");
          return { suspended: true };
        }
        const target = (
          await client.query<CurrentAuthUser>(
            `SELECT id, name, email, "emailVerified", role, approval FROM auth_user
             WHERE id = $1 AND erased_at IS NULL FOR UPDATE`,
            [userId],
          )
        ).rows[0];
        if (!target) refuse(404, "ACCOUNT_NOT_FOUND");
        if (target.role === "owner" || target.id === actor.id)
          refuse(403, "OWNER_TARGET_FORBIDDEN");
        if (target.approval !== "approved") refuse(409, "APPROVAL_CONFLICT");
        await suspendAccountInTransaction(client, actor, target);
        const id = randomUUID();
        await client.query(
          `INSERT INTO account_suspension (id, request_id, user_id, reason, suspended_by)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, request.requestId, target.id, request.reason, actor.id],
        );
        await queueModerationMail(client, "account-suspension", target.id, {
          accountSuspensionId: id,
        });
        return { suspended: true };
      });
    },
  };
}

export type ModerationService = ReturnType<typeof createModerationService>;
