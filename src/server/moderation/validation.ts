import {
  type FindingKind,
  findingKind,
  type ModerationRule,
  moderationLimits,
  moderationRule,
  type QueueState,
  type WarningSource,
  warningSource,
} from "../../lib/moderation";

/**
 * Input checks of the moderation endpoints (spec docs/OPOMENE-I-RECENZIJE.md section 5). Every
 * text is counted as the table counts it (char_length: code points), trimmed as the table wants
 * it (= btrim) and refused with control characters, so what passes here cannot fail a CHECK.
 */
export class ModerationError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super("Moderation action could not be completed.");
  }
}
export function refuse(status: number, code: string, details: Record<string, unknown> = {}): never {
  throw new ModerationError(status, code, details);
}
function invalid(): never {
  refuse(400, "INVALID_REQUEST");
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const accountPattern = /^[A-Za-z0-9_-]{1,128}$/;

export function moderationUuid(value: unknown): string {
  if (typeof value !== "string" || !uuidPattern.test(value)) invalid();
  return value.toLowerCase();
}
export function moderationAccountId(value: unknown): string {
  if (typeof value !== "string" || !accountPattern.test(value)) invalid();
  return value;
}

/** A text the person wrote: line breaks kept, other control characters refused, trimmed. */
export function moderationText(value: unknown, [min, max]: readonly [number, number]): string {
  if (typeof value !== "string" || value.length > max * 2 + 16) invalid();
  const text = value.replace(/\r\n?/g, "\n").trim();
  const letters = Array.from(text);
  if (letters.length < min || letters.length > max) invalid();
  for (const letter of letters) {
    const code = letter.codePointAt(0) ?? 0;
    if ((code < 32 && letter !== "\n") || (code >= 127 && code < 160)) invalid();
  }
  return text;
}
/** A single-line name such as a city: no line breaks at all. */
function lineText(value: unknown, bounds: readonly [number, number]): string {
  const text = moderationText(value, bounds);
  if (text.includes("\n")) invalid();
  return text;
}

export function readRule(value: unknown): ModerationRule {
  if (!moderationRule(value)) invalid();
  return value;
}
export function readFinding(value: unknown): FindingKind {
  if (!findingKind(value)) invalid();
  return value;
}
export function readSource(value: unknown): WarningSource {
  if (!warningSource(value)) invalid();
  return value;
}
export function readQueueState(value: unknown): QueueState {
  if (value !== "open" && value !== "resolved") invalid();
  return value;
}
export function readPage(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,3})$/.test(value)) invalid();
  return Number(value);
}
export function readSlot(value: unknown): number {
  if (typeof value !== "string" || !/^[1-4]$/.test(value)) invalid();
  return Number(value);
}

/** 1 to 10 cities or areas, 2 to 60 letters each, the same one only once (any case). */
export function readAreas(value: unknown): string[] {
  const [min, max] = moderationLimits.areas;
  if (!Array.isArray(value) || value.length < min || value.length > max) invalid();
  const seen = new Set<string>();
  const areas: string[] = [];
  for (const item of value) {
    const area = lineText(item, moderationLimits.area);
    const key = area.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    areas.push(area);
  }
  return areas;
}

/** A real calendar day written as YYYY-MM-DD. */
export function readDay(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    refuse(400, "VISIT_DATE_INVALID");
  const [year, month, date] = value.split("-").map(Number) as [number, number, number];
  const parsed = new Date(Date.UTC(year, month - 1, date));
  if (
    year < 2020 ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== date
  )
    refuse(400, "VISIT_DATE_INVALID");
  return value;
}

/** A flat JSON object with only the given keys, every required one present. */
export function flatObject(
  input: unknown,
  allowed: readonly string[],
  required: readonly string[] = allowed,
): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some((key) => !allowed.includes(key))) invalid();
  if (required.some((key) => !Object.hasOwn(value, key))) invalid();
  return value;
}

export type InspectionRequest = {
  businessId: string;
  reportId: string | null;
  rule: ModerationRule;
  brief: string;
  inspectorId: string;
  requestId: string;
};
export function readInspectionRequest(input: unknown): InspectionRequest {
  const v = flatObject(
    input,
    ["businessId", "reportId", "rule", "brief", "inspectorId", "idempotencyKey"],
    ["businessId", "rule", "brief", "inspectorId", "idempotencyKey"],
  );
  return {
    businessId: moderationUuid(v.businessId),
    reportId: v.reportId === undefined || v.reportId === null ? null : moderationUuid(v.reportId),
    rule: readRule(v.rule),
    brief: moderationText(v.brief, moderationLimits.brief),
    inspectorId: moderationAccountId(v.inspectorId),
    requestId: moderationUuid(v.idempotencyKey),
  };
}

export type WarningRequest = {
  businessId: string;
  rule: ModerationRule;
  finding: string;
  source: WarningSource;
  inspectionId: string | null;
  reportId: string | null;
  confirmSuspension: boolean;
  requestId: string;
};
export function readWarningRequest(input: unknown): WarningRequest {
  const v = flatObject(
    input,
    [
      "businessId",
      "rule",
      "finding",
      "source",
      "inspectionId",
      "reportId",
      "confirmSuspension",
      "idempotencyKey",
    ],
    ["businessId", "rule", "finding", "source", "idempotencyKey"],
  );
  const source = readSource(v.source);
  const inspectionId =
    v.inspectionId === undefined || v.inspectionId === null ? null : moderationUuid(v.inspectionId);
  // "Inspektor" only with the inspection whose finding it is; else "Administracija".
  if ((source === "inspector") !== (inspectionId !== null)) invalid();
  if (v.confirmSuspension !== undefined && typeof v.confirmSuspension !== "boolean") invalid();
  return {
    businessId: moderationUuid(v.businessId),
    rule: readRule(v.rule),
    finding: moderationText(v.finding, moderationLimits.finding),
    source,
    inspectionId,
    reportId: v.reportId === undefined || v.reportId === null ? null : moderationUuid(v.reportId),
    confirmSuspension: v.confirmSuspension === true,
    requestId: moderationUuid(v.idempotencyKey),
  };
}

export function readSuspensionRequest(input: unknown): { reason: string; requestId: string } {
  const v = flatObject(input, ["reason", "idempotencyKey"]);
  return {
    reason: moderationText(v.reason, moderationLimits.reason),
    requestId: moderationUuid(v.idempotencyKey),
  };
}

export type FindingRequest = { finding: FindingKind; observed: string; visitedOn: string };
export function readFindingRequest(input: unknown): FindingRequest {
  const v = flatObject(input, ["finding", "observed", "visitedOn"]);
  return {
    finding: readFinding(v.finding),
    observed: moderationText(v.observed, moderationLimits.observed),
    visitedOn: readDay(v.visitedOn),
  };
}

export type ReportRequest = { businessId: string; rule: ModerationRule; details: string };
export function readReportRequest(input: unknown): ReportRequest {
  const v = flatObject(input, ["businessId", "rule", "details"]);
  return {
    businessId: moderationUuid(v.businessId),
    rule: readRule(v.rule),
    details: moderationText(v.details, moderationLimits.reportDetails),
  };
}

export function readCity(value: string | null): string | null {
  if (value === null) return null;
  return lineText(value, [1, 100]);
}

export const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
