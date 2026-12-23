import type { PoolClient } from "pg";
import type { AdminCaseKind } from "../../lib/admin-home";
import {
  type FindingKind,
  findingKinds,
  type ModerationRule,
  moderationRules,
  type QueueItem,
} from "../../lib/moderation";
import {
  type ReviewReportItem,
  type ReviewReportReason,
  reviewComplaints,
} from "../../lib/reviews";
import { type SupportSubject, supportCaseTitle } from "../../lib/support-requests";
import { getAccountService } from "../auth/accounts";
import { getModerationServices } from "../moderation";
import { getSupportRequests, type OpenSupportRequest } from "../support-requests";

type Query = Pick<PoolClient, "query">;

export const requestKind = (subject: SupportSubject): AdminCaseKind =>
  subject === "help"
    ? "question"
    : subject === "verification" || subject === "deletion"
      ? subject
      : "report";

/** A reported review, a reported breach of the rules, or an inspector's finding, that waits. */
export type WaitingReport = { id: string; business: string; at: Date } & (
  | { kind: "reviews"; reason: ReviewReportReason; rule: null; finding: null }
  | { kind: "moderation"; reason: null; rule: ModerationRule; finding: null }
  | { kind: "moderation"; reason: null; rule: null; finding: FindingKind }
);
/** The newest of them first; the same rows the menu counts (readAdminTodayQueues). */
export async function readWaitingReports(client: Query): Promise<WaitingReport[]> {
  const { rows } = await client.query<WaitingReport>(
    `SELECT r.id, 'reviews' AS kind, b.title AS business, r.created_at AS at,
            r.reason, NULL::text AS rule, NULL::text AS finding
       FROM business_review_report r JOIN directory_business b ON b.id=r.business_id
      WHERE r.status='open'
     UNION ALL
     SELECT r.id, 'moderation', b.title, r.created_at, NULL, r.rule, NULL
       FROM business_report r JOIN directory_business b ON b.id=r.business_id
      WHERE r.status='open'
     UNION ALL
     SELECT i.id, 'moderation', b.title, i.reported_at, NULL, NULL, i.finding
       FROM inspection i JOIN directory_business b ON b.id=i.business_id
      WHERE i.status='reported'
     ORDER BY at DESC, id LIMIT 100`,
  );
  return rows;
}

/** One line of "Prijave i pravila · Čeka". */
export type ReportRow = { id: string; kind: AdminCaseKind; title: string; sub: string; at: Date };
/** The one that is opened beside the list. */
export type OpenedReport =
  | { kind: "request"; item: OpenSupportRequest }
  | { kind: "reviews"; item: ReviewReportItem }
  | { kind: "moderation"; item: QueueItem };

function requestRow({ id, subject, name, details, createdAt }: OpenSupportRequest): ReportRow {
  const kind = requestKind(subject);
  return {
    id,
    kind,
    title: kind === "report" ? supportCaseTitle(subject, name) : name,
    sub:
      kind === "verification"
        ? "Traži verifikaciju profila"
        : kind === "deletion"
          ? "Traži brisanje naloga"
          : details,
    at: createdAt,
  };
}
const reportRow = ({
  id,
  kind,
  business,
  reason,
  rule,
  finding,
  at,
}: WaitingReport): ReportRow => ({
  id,
  kind,
  title: `${reason ? "Recenzija" : rule ? "Prijava" : "Nalaz"}: ${business}`,
  sub: reason ? reviewComplaints[reason] : rule ? moderationRules[rule] : findingKinds[finding],
  at,
});

/**
 * What waits in "Prijave i pravila", newest first, and the one that is opened: the asked one, or
 * the first. The requests come 30 a page; the reports of reviews and of broken rules, which are
 * few, all stand on the first page. `opened` is null when nothing waits or the asked one is
 * already closed. Null while the server has no database.
 */
export async function readReports(headers: Headers, page: number, asked: string | null) {
  const support = getSupportRequests();
  const moderation = getModerationServices();
  const accounts = getAccountService();
  if (!support || !moderation || !accounts) return null;
  const { requests, more, operatorId } = await support.pending(headers, page);
  const reports = page === 0 ? await accounts.adminRead(headers, readWaitingReports, false) : [];
  const rows = [...requests.map(requestRow), ...reports.map(reportRow)].sort(
    (a, b) => b.at.getTime() - a.at.getTime(),
  );
  const id = asked ?? rows[0]?.id ?? null;

  async function open(id: string): Promise<OpenedReport | null> {
    const request =
      requests.find((item) => item.id === id) ??
      (await support?.pending(headers, 0, id))?.requests[0];
    if (request) return { kind: "request", item: request };
    const review = (await moderation?.reviewReports.list(headers, "open", 0, id))?.items[0];
    if (review) return { kind: "reviews", item: review };
    const item = (await moderation?.admin.queue(headers, "open", 0, id))?.items[0];
    return item ? { kind: "moderation", item } : null;
  }
  return { rows, more, operatorId, id, opened: id && (await open(id)) };
}
