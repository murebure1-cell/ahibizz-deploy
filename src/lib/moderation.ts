import { inspectorsPath, moderationQueuePath } from "./admin-navigation";
import { msg } from "./i18n/translate";
import { isPackageId, type PackageId } from "./packages";
import { type ReviewReportReason, reviewReportReason } from "./reviews";

/**
 * Warnings, inspection and business suspension (the owner's decisions of 2026-11-30; spec
 * docs/OPOMENE-I-RECENZIJE.md, migration 0071). Shared by the server and the browser: the rule
 * list, bounds, the shapes the API answers with, strict readers of those answers and the client.
 */
export const moderationRules = {
  islamic_principles: msg("Islamski principi"),
  forbidden_offer: msg("Zabranjeno u ponudi"),
  meat_standard: msg("Standard za meso"),
  false_review: msg("Lažna recenzija"),
  inaccurate_data: msg("Netačni podaci"),
  other: msg("Drugo"),
} as const;
export type ModerationRule = keyof typeof moderationRules;
export const moderationRuleIds = Object.keys(moderationRules) as ModerationRule[];
/** The third warning suspends the business. Warnings do not expire. */
export const warningLimit = 3;
export const findingKinds = {
  confirmed: msg("Prekršaj potvrđen"),
  all_fine: msg("Sve u redu"),
} as const;
export type FindingKind = keyof typeof findingKinds;
export const warningSources = {
  inspector: msg("Inspektor"),
  administration: msg("Administracija"),
} as const;
export type WarningSource = keyof typeof warningSources;

/** Character bounds, the same as the table's CHECKs (char_length). */
export const moderationLimits = {
  reportDetails: [20, 1000],
  brief: [10, 600],
  observed: [10, 1000],
  finding: [10, 1000],
  reason: [10, 1000],
  area: [2, 60],
  areas: [1, 10],
  images: 4,
} as const;
export const moderationPageSize = 30;

export type ReportStatus = "open" | "inspecting" | "warned" | "dismissed";
export type InspectionStatus = "assigned" | "reported" | "warned" | "closed" | "cancelled";
export type QueueState = "open" | "resolved";

export function moderationRule(value: unknown): value is ModerationRule {
  return typeof value === "string" && Object.hasOwn(moderationRules, value);
}
export function findingKind(value: unknown): value is FindingKind {
  return value === "confirmed" || value === "all_fine";
}
export function warningSource(value: unknown): value is WarningSource {
  return value === "inspector" || value === "administration";
}

export type QueueReport = {
  type: "report";
  id: string;
  businessId: string;
  businessTitle: string;
  city: string | null;
  rule: ModerationRule;
  details: string;
  fromGuest: boolean;
  /** The member who reported, for the administration only; null for a guest or an erased account. */
  reporterName: string | null;
  status: ReportStatus;
  createdAt: string;
  decidedAt: string | null;
};
export type QueueInspection = {
  type: "inspection";
  id: string;
  businessId: string;
  businessTitle: string;
  city: string | null;
  rule: ModerationRule;
  brief: string;
  status: InspectionStatus;
  inspectorName: string;
  reportId: string | null;
  assignedAt: string;
  finding: FindingKind | null;
  observed: string | null;
  visitedOn: string | null;
  reportedAt: string | null;
  images: number;
  decidedAt: string | null;
};
/**
 * An owner's report of a review he thinks is false, listed read-only in the queue (slice 4);
 * it is decided on the screen of reported reviews.
 */
export type QueueReviewReport = {
  type: "review-report";
  id: string;
  businessId: string;
  businessTitle: string;
  city: string | null;
  rule: "false_review";
  reason: ReviewReportReason;
  explanation: string;
  status: "open";
  createdAt: string;
};
export type QueueItem = QueueReport | QueueInspection | QueueReviewReport;
export type ModerationQueue = {
  state: QueueState;
  page: number;
  hasMore: boolean;
  openCount: number;
  items: QueueItem[];
  operatorId: string;
};
export type InspectorChoice = { id: string; name: string; areas: string[]; matches: boolean };
export type InspectorEntry = { id: string; name: string; areas: string[]; active: boolean };
export type WarningSummary = {
  id: string;
  sequence: number;
  rule: ModerationRule;
  finding: string;
  source: WarningSource;
  issuedAt: string;
};
/** One warning on the account's screen, with the slots of its evidence photos (owner, 2026-12-11). */
export type AccountWarning = WarningSummary & { images: number[] };
export type AccountBusinessWarnings = {
  id: string;
  title: string;
  city: string | null;
  count: number;
  suspended: boolean;
  warnings: AccountWarning[];
};
/**
 * Screen 1. The e-mail and the membership (owner, 2026-12-11, "DA") are read for the
 * administration alone and are shown nowhere else; `membership` is null for an account the
 * memberships do not limit (the administration, the founder).
 */
export type AccountWarnings = {
  id: string;
  name: string;
  initials: string;
  email: string;
  membership: PackageId | null;
  approval: "pending" | "approved" | "suspended";
  businesses: AccountBusinessWarnings[];
  operatorId: string;
};
export type WarningResult = { id: string; sequence: number; suspended: boolean };
/**
 * Screen 2 as its page reads it on the server: the business with its count, and the inspection
 * or the report the warning follows. Only the administration reads it.
 */
export type WarningDraft = {
  operatorId: string;
  business: {
    id: string;
    title: string;
    city: string | null;
    ownerId: string;
    /** The owner's name for the administration (owner, 2026-12-11); none once erased. */
    ownerName: string | null;
    count: number;
    suspended: boolean;
  };
  inspection: {
    id: string;
    rule: ModerationRule;
    status: InspectionStatus;
    finding: FindingKind | null;
    observed: string | null;
    visitedOn: string | null;
    images: number[];
  } | null;
  report: { id: string; rule: ModerationRule; details: string; status: ReportStatus } | null;
};
/**
 * "Nova opomena" without a business (owner, 2026-12-11, "DA"): a published business the
 * administration may warn, with its owner and its count to three. Only the administration reads it.
 */
export type WarningBusiness = {
  id: string;
  title: string;
  city: string | null;
  /** The logo, else the cover, as the public profile shows it. */
  photo: string | null;
  ownerId: string;
  ownerName: string | null;
  count: number;
};
export type WarningBusinesses = {
  page: number;
  hasMore: boolean;
  query: string | null;
  items: WarningBusiness[];
};
/** Screen 7 for one account: whether it may carry the mark, the mark and its areas. */
export type InspectorAccount = {
  operatorId: string;
  id: string;
  name: string;
  initials: string;
  /** An approved, confirmed personal member: only such an account can be an inspector. */
  eligible: boolean;
  marked: boolean;
  areas: string[];
};
/** Where the administration's moderation screens live. */
export const moderationPaths = {
  queue: moderationQueuePath,
  newWarning: `${moderationQueuePath}/nova`,
  inspectors: inspectorsPath,
  inspection: "/inspekcija",
} as const;
/** Izdate opomene (owner, 2026-12-11): every warning given, newest first, under Opomene. */
export const issuedWarningsPath = `${moderationQueuePath}/izdate`;
export const accountWarningsPath = (userId: string) =>
  `${moderationQueuePath}/nalog/${encodeURIComponent(userId)}`;
export const warningRedirectPath = (warningId: string) =>
  `${moderationQueuePath}/opomena/${encodeURIComponent(warningId)}`;
export const inspectorPath = (userId: string) =>
  `${moderationPaths.inspectors}/${encodeURIComponent(userId)}`;
export const inspectionTaskPath = (id: string) =>
  `${moderationPaths.inspection}/${encodeURIComponent(id)}`;
export const reportBusinessPath = (businessId: string) =>
  `/djelatnosti/${encodeURIComponent(businessId)}/prijavi`;
export function newWarningPath(
  businessId: string,
  from?: { inspection?: string; report?: string },
): string {
  const query = new URLSearchParams({ djelatnost: businessId });
  if (from?.inspection) query.set("inspekcija", from.inspection);
  else if (from?.report) query.set("prijava", from.report);
  return `${moderationPaths.newWarning}?${query}`;
}
export type InspectionTask = {
  id: string;
  businessTitle: string;
  addressLine: string | null;
  city: string | null;
  rule: ModerationRule;
  brief: string;
  status: Exclude<InspectionStatus, "cancelled">;
  assignedAt: string;
  finding: FindingKind | null;
  observed: string | null;
  visitedOn: string | null;
  images: number[];
};
export type InspectionTasks = { accountId: string; items: InspectionTask[] };
export type OwnWarning = {
  id: string;
  sequence: number;
  rule: ModerationRule;
  finding: string;
  issuedAt: string;
  /** The day of the unannounced visit, for a warning from an inspection. */
  checkedOn: string | null;
};
export type OwnBusinessWarnings = {
  businessId: string;
  title: string;
  suspended: boolean;
  count: number;
  warnings: OwnWarning[];
};

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const accountId = /^[A-Za-z0-9_-]{1,128}$/;
const day = /^\d{4}-\d{2}-\d{2}$/;
function invalid(): never {
  throw new Error("invalid_moderation_response");
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}
function list(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value) || value.length > max) invalid();
  return value;
}
function id(value: unknown): string {
  if (typeof value !== "string" || !uuid.test(value)) invalid();
  return value;
}
function account(value: unknown): string {
  if (typeof value !== "string" || !accountId.test(value)) invalid();
  return value;
}
function text(value: unknown, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) invalid();
  return value;
}
function optionalText(value: unknown, max: number): string | null {
  return value === null ? null : text(value, max);
}
function instant(value: unknown): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) invalid();
  return value;
}
function optionalInstant(value: unknown): string | null {
  return value === null ? null : instant(value);
}
function optionalDay(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || !day.test(value)) invalid();
  return value;
}
function integer(value: unknown, min: number, max: number): number {
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) invalid();
  return value as number;
}
function bool(value: unknown): boolean {
  if (typeof value !== "boolean") invalid();
  return value;
}
function rule(value: unknown): ModerationRule {
  if (!moderationRule(value)) invalid();
  return value;
}
function optionalFinding(value: unknown): FindingKind | null {
  if (value === null) return null;
  if (!findingKind(value)) invalid();
  return value;
}
function oneOf<T extends string>(value: unknown, values: readonly T[]): T {
  if (typeof value !== "string" || !values.includes(value as T)) invalid();
  return value as T;
}
const reportStatuses = ["open", "inspecting", "warned", "dismissed"] as const;
const inspectionStatuses = ["assigned", "reported", "warned", "closed", "cancelled"] as const;
const areas = (value: unknown) => list(value, moderationLimits.areas[1]).map((a) => text(a, 60));

export function readQueueItem(value: unknown): QueueItem {
  const v = record(value);
  const base = {
    id: id(v.id),
    businessId: id(v.businessId),
    businessTitle: text(v.businessTitle, 120),
    city: optionalText(v.city, 100),
    rule: rule(v.rule),
  };
  if (v.type === "review-report") {
    if (base.rule !== "false_review" || !reviewReportReason(v.reason) || v.status !== "open")
      invalid();
    return {
      type: "review-report",
      ...base,
      rule: "false_review",
      reason: v.reason,
      explanation: text(v.explanation, 800),
      status: "open",
      createdAt: instant(v.createdAt),
    };
  }
  if (v.type === "report")
    return {
      type: "report",
      ...base,
      details: text(v.details, 1000),
      fromGuest: bool(v.fromGuest),
      reporterName: optionalText(v.reporterName, 100),
      status: oneOf(v.status, reportStatuses),
      createdAt: instant(v.createdAt),
      decidedAt: optionalInstant(v.decidedAt),
    };
  if (v.type !== "inspection") invalid();
  return {
    type: "inspection",
    ...base,
    brief: text(v.brief, 600),
    status: oneOf(v.status, inspectionStatuses),
    inspectorName: text(v.inspectorName, 100),
    reportId: v.reportId === null ? null : id(v.reportId),
    assignedAt: instant(v.assignedAt),
    finding: optionalFinding(v.finding),
    observed: optionalText(v.observed, 1000),
    visitedOn: optionalDay(v.visitedOn),
    reportedAt: optionalInstant(v.reportedAt),
    images: integer(v.images, 0, moderationLimits.images),
    decidedAt: optionalInstant(v.decidedAt),
  };
}
export function readModerationQueue(value: unknown): ModerationQueue {
  const v = record(value);
  return {
    state: oneOf(v.state, ["open", "resolved"] as const),
    page: integer(v.page, 0, 9999),
    hasMore: bool(v.hasMore),
    openCount: integer(v.openCount, 0, Number.MAX_SAFE_INTEGER),
    items: list(v.items, moderationPageSize).map(readQueueItem),
    operatorId: account(v.operatorId),
  };
}
export function readInspectorChoices(value: unknown): InspectorChoice[] {
  return list(record(value).items, 500).map((item) => {
    const v = record(item);
    return {
      id: account(v.id),
      name: text(v.name, 100),
      areas: areas(v.areas),
      matches: bool(v.matches),
    };
  });
}
export function readInspectorEntries(value: unknown): InspectorEntry[] {
  return list(record(value).items, 500).map((item) => {
    const v = record(item);
    return {
      id: account(v.id),
      name: text(v.name, 100),
      areas: areas(v.areas),
      active: bool(v.active),
    };
  });
}
function readWarningSummary(value: unknown): WarningSummary {
  const v = record(value);
  return {
    id: id(v.id),
    sequence: integer(v.sequence, 1, warningLimit),
    rule: rule(v.rule),
    finding: text(v.finding, 1000),
    source: oneOf(v.source, ["inspector", "administration"] as const),
    issuedAt: instant(v.issuedAt),
  };
}
function slots(value: unknown): number[] {
  const found = list(value, moderationLimits.images).map((slot) =>
    integer(slot, 1, moderationLimits.images),
  );
  if (new Set(found).size !== found.length) invalid();
  return found;
}
export function readAccountWarnings(value: unknown): AccountWarnings {
  const v = record(value);
  return {
    id: account(v.id),
    name: text(v.name, 100),
    initials: typeof v.initials === "string" && v.initials.length <= 4 ? v.initials : invalid(),
    email: text(v.email, 320),
    membership: v.membership === null ? null : isPackageId(v.membership) ? v.membership : invalid(),
    approval: oneOf(v.approval, ["pending", "approved", "suspended"] as const),
    operatorId: account(v.operatorId),
    businesses: list(v.businesses, 500).map((item) => {
      const b = record(item);
      return {
        id: id(b.id),
        title: text(b.title, 120),
        city: optionalText(b.city, 100),
        count: integer(b.count, 0, warningLimit),
        suspended: bool(b.suspended),
        warnings: list(b.warnings, warningLimit).map((warning) => ({
          ...readWarningSummary(warning),
          images: slots(record(warning).images),
        })),
      };
    }),
  };
}
const photoPath =
  /^\/api\/business-media\/public\/[0-9a-f-]{36}\/(?:logo|cover)\/\d{1,2}\?v=\d{1,12}$/i;
export function readWarningBusinesses(value: unknown): WarningBusinesses {
  const v = record(value);
  return {
    page: integer(v.page, 0, 9999),
    hasMore: bool(v.hasMore),
    query: optionalText(v.query, 80),
    items: list(v.items, moderationPageSize).map((item) => {
      const b = record(item);
      if (b.photo !== null && (typeof b.photo !== "string" || !photoPath.test(b.photo))) invalid();
      return {
        id: id(b.id),
        title: text(b.title, 120),
        city: optionalText(b.city, 100),
        photo: b.photo as string | null,
        ownerId: account(b.ownerId),
        ownerName: optionalText(b.ownerName, 100),
        count: integer(b.count, 0, warningLimit),
      };
    }),
  };
}
export function readWarningResult(value: unknown): WarningResult {
  const v = record(value);
  return {
    id: id(v.id),
    sequence: integer(v.sequence, 1, warningLimit),
    suspended: bool(v.suspended),
  };
}
export function readInspectionTask(value: unknown): InspectionTask {
  const v = record(value);
  return {
    id: id(v.id),
    businessTitle: text(v.businessTitle, 120),
    addressLine: optionalText(v.addressLine, 200),
    city: optionalText(v.city, 100),
    rule: rule(v.rule),
    brief: text(v.brief, 600),
    status: oneOf(v.status, ["assigned", "reported", "warned", "closed"] as const),
    assignedAt: instant(v.assignedAt),
    finding: optionalFinding(v.finding),
    observed: optionalText(v.observed, 1000),
    visitedOn: optionalDay(v.visitedOn),
    images: list(v.images, moderationLimits.images).map((slot) =>
      integer(slot, 1, moderationLimits.images),
    ),
  };
}
export function readInspectionTasks(value: unknown): InspectionTasks {
  const v = record(value);
  return {
    accountId: account(v.accountId),
    items: list(v.items, 520).map(readInspectionTask),
  };
}
export function readOwnWarnings(value: unknown): OwnBusinessWarnings[] {
  return list(record(value).items, 500).map((item) => {
    const v = record(item);
    return {
      businessId: id(v.businessId),
      title: text(v.title, 120),
      suspended: bool(v.suspended),
      count: integer(v.count, 0, warningLimit),
      warnings: list(v.warnings, warningLimit).map((warning) => {
        const w = record(warning);
        return {
          id: id(w.id),
          sequence: integer(w.sequence, 1, warningLimit),
          rule: rule(w.rule),
          finding: text(w.finding, 1000),
          issuedAt: instant(w.issuedAt),
          checkedOn: optionalDay(w.checkedOn),
        };
      }),
    };
  });
}

export class ModerationClientError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

type Fetcher = typeof fetch;
async function call(
  fetcher: Fetcher,
  path: string,
  method: string,
  body?: unknown,
  accountId?: string,
  signal?: AbortSignal,
) {
  const json = body !== undefined && !(body instanceof Blob);
  const response = await fetcher(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    signal,
    headers: {
      ...(json ? { "Content-Type": "application/json" } : {}),
      ...(body instanceof Blob ? { "Content-Type": body.type } : {}),
      ...(accountId ? { "X-AhiBizz-Account-ID": accountId } : {}),
    },
    ...(body === undefined ? {} : { body: json ? JSON.stringify(body) : (body as Blob) }),
  });
  const value = await response.json().catch(() => null);
  if (!response.ok) {
    const details = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
    throw new ModerationClientError(
      typeof details.code === "string" ? details.code : "MODERATION_UNAVAILABLE",
      response.status,
      details,
    );
  }
  return value;
}
const segment = (value: string) => {
  if (!accountId.test(value)) throw new Error("invalid_moderation_id");
  return encodeURIComponent(value);
};
const slotPath = (slot: number) => {
  if (!Number.isInteger(slot) || slot < 1 || slot > moderationLimits.images)
    throw new Error("invalid_moderation_slot");
  return String(slot);
};

export type WarningInput = {
  businessId: string;
  rule: ModerationRule;
  finding: string;
  source: WarningSource;
  inspectionId?: string;
  reportId?: string;
  confirmSuspension?: boolean;
  idempotencyKey: string;
};
export type InspectionInput = {
  businessId: string;
  reportId?: string;
  rule: ModerationRule;
  brief: string;
  inspectorId: string;
  idempotencyKey: string;
};

/** The administration's moderation API (`/api/admin/moderation`). Writes carry the operator. */
export function createModerationAdminApi(fetcher: Fetcher = fetch) {
  const base = "/api/admin/moderation";
  return {
    queue: async (state: QueueState, page = 0, signal?: AbortSignal) =>
      readModerationQueue(
        await call(
          fetcher,
          `${base}/queue?state=${state}&page=${page}`,
          "GET",
          undefined,
          undefined,
          signal,
        ),
      ),
    dismissReport: (id: string, operator: string) =>
      call(fetcher, `${base}/reports/${segment(id)}/dismiss`, "POST", {}, operator),
    inspectors: async (city: string | null) =>
      readInspectorChoices(
        await call(
          fetcher,
          `${base}/inspectors${city ? `?${new URLSearchParams({ city })}` : ""}`,
          "GET",
        ),
      ),
    inspectorList: async () =>
      readInspectorEntries(await call(fetcher, `${base}/inspectors/list`, "GET")),
    markInspector: (userId: string, areas: string[], operator: string, signal?: AbortSignal) =>
      call(fetcher, `${base}/inspectors/${segment(userId)}`, "PUT", { areas }, operator, signal),
    unmarkInspector: (userId: string, operator: string, signal?: AbortSignal) =>
      call(fetcher, `${base}/inspectors/${segment(userId)}`, "DELETE", undefined, operator, signal),
    sendInspector: async (input: InspectionInput, operator: string) =>
      record(await call(fetcher, `${base}/inspections`, "POST", input, operator)),
    cancelInspection: (id: string, operator: string) =>
      call(fetcher, `${base}/inspections/${segment(id)}/cancel`, "POST", {}, operator),
    closeInspection: (id: string, operator: string) =>
      call(fetcher, `${base}/inspections/${segment(id)}/close`, "POST", {}, operator),
    account: async (userId: string) =>
      readAccountWarnings(await call(fetcher, `${base}/accounts/${segment(userId)}`, "GET")),
    /** Published businesses for "Nova opomena", by title, city or owner's name; 0-based pages. */
    warningBusinesses: async (
      page: number,
      query: string,
      operator: string,
      signal?: AbortSignal,
    ) =>
      readWarningBusinesses(
        await call(
          fetcher,
          `${base}/businesses?${new URLSearchParams({ page: String(page), ...(query ? { q: query } : {}) })}`,
          "GET",
          undefined,
          operator,
          signal,
        ),
      ),
    warn: async (input: WarningInput, operator: string) =>
      readWarningResult(await call(fetcher, `${base}/warnings`, "POST", input, operator)),
    warningImage: (id: string, slot: number, image: Blob, operator: string) =>
      call(
        fetcher,
        `${base}/warnings/${segment(id)}/images/${slotPath(slot)}`,
        "PUT",
        image,
        operator,
      ),
    imagePath: (kind: "inspection" | "warning", id: string, slot: number) =>
      `${base}/images/${kind}/${segment(id)}/${slotPath(slot)}`,
    suspendAccount: (userId: string, reason: string, idempotencyKey: string, operator: string) =>
      call(
        fetcher,
        `${base}/accounts/${segment(userId)}/suspend`,
        "POST",
        { reason, idempotencyKey },
        operator,
      ),
  };
}

/** The inspector's own tasks (`/api/inspection`). */
export function createInspectionApi(fetcher: Fetcher = fetch) {
  const base = "/api/inspection/tasks";
  return {
    tasks: async (signal?: AbortSignal) =>
      readInspectionTasks(await call(fetcher, base, "GET", undefined, undefined, signal)),
    task: async (id: string) =>
      readInspectionTask(record(await call(fetcher, `${base}/${segment(id)}`, "GET")).task),
    putImage: (id: string, slot: number, image: Blob, account: string) =>
      call(fetcher, `${base}/${segment(id)}/images/${slotPath(slot)}`, "PUT", image, account),
    deleteImage: (id: string, slot: number, account: string) =>
      call(
        fetcher,
        `${base}/${segment(id)}/images/${slotPath(slot)}`,
        "DELETE",
        undefined,
        account,
      ),
    finding: (
      id: string,
      input: { finding: FindingKind; observed: string; visitedOn: string },
      account: string,
    ) => call(fetcher, `${base}/${segment(id)}/finding`, "POST", input, account),
  };
}

/** The owner's own warnings and the public report of a business (`/api/moderation`). */
export function createModerationApi(fetcher: Fetcher = fetch) {
  return {
    own: async (signal?: AbortSignal) =>
      readOwnWarnings(
        await call(fetcher, "/api/moderation/own", "GET", undefined, undefined, signal),
      ),
    report: async (input: { businessId: string; rule: ModerationRule; details: string }) =>
      record(await call(fetcher, "/api/moderation/reports", "POST", input)).sent === true,
  };
}

/**
 * A business's warnings for its owner, newest first (the owner's decision of 2026-12-01): all of
 * them, at most three, so the owner sees how many remain before the third suspends it.
 */
export function ownWarningsNewestFirst(warnings: readonly OwnWarning[]): OwnWarning[] {
  return [...warnings].sort((a, b) => b.sequence - a.sequence).slice(0, warningLimit);
}
