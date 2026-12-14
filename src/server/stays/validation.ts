import {
  cancelNoteLength,
  extraRulesLength,
  isCancelDays,
  isRuleClock,
  permissionChoices,
  type StayRulesInput,
  smokingChoices,
} from "../../lib/stay-rules";
import {
  type StayDecisionInput,
  type StayRequestInput,
  type StayUnitInput,
  stayGuestCeiling,
  stayNights,
} from "../../lib/stays";
import { AccountAccessError } from "../auth/accounts";

export function fail(status: number, code: string): never {
  throw new AccountAccessError(status, code);
}
function invalid(): never {
  return fail(400, "INVALID_STAY_INPUT");
}
export function uuid(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  )
    invalid();
  return value.toLowerCase();
}
function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !keys.includes(k))
  )
    invalid();
  return value as Record<string, unknown>;
}
function integer(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)
    invalid();
  return value;
}
function text(value: unknown, max: number) {
  if (
    typeof value !== "string" ||
    /\p{Cc}/u.test(value) ||
    !value.trim() ||
    value.trim().length > max
  )
    invalid();
  return value.trim();
}
export function unitInput(input: unknown): StayUnitInput {
  const v = object(input, [
    "id",
    "expectedVersion",
    "name",
    "type",
    "beds",
    "maxGuests",
    "description",
    "photoSlots",
    "priceMinor",
    "enabled",
  ]);
  const expectedVersion = integer(v.expectedVersion, 0, 2147483646);
  if (
    (expectedVersion > 0 && !v.id) ||
    (v.type !== "room" && v.type !== "apartment") ||
    typeof v.enabled !== "boolean"
  )
    invalid();
  let photos: number[] | undefined;
  if (v.photoSlots !== undefined) {
    if (
      !Array.isArray(v.photoSlots) ||
      v.photoSlots.length > 8 ||
      v.photoSlots.some((s) => typeof s !== "number" || !Number.isInteger(s) || s < 1 || s > 8) ||
      new Set(v.photoSlots).size !== v.photoSlots.length
    )
      fail(400, "INVALID_STAY_PHOTO");
    photos = v.photoSlots;
  }
  return {
    ...(v.id === undefined ? {} : { id: uuid(v.id) }),
    expectedVersion,
    name: text(v.name, 100),
    type: v.type,
    beds: integer(v.beds, 1, 99),
    // Left out by a form that does not know the field: the unit keeps what it has.
    ...(v.maxGuests === undefined
      ? {}
      : { maxGuests: v.maxGuests === null ? null : integer(v.maxGuests, 1, stayGuestCeiling) }),
    description: v.description == null || v.description === "" ? null : text(v.description, 1000),
    ...(photos === undefined ? {} : { photoSlots: photos }),
    priceMinor: integer(v.priceMinor, 0, 10000000),
    enabled: v.enabled,
  };
}
export function versionInput(input: unknown) {
  return integer(object(input, ["expectedVersion"]).expectedVersion, 1, 2147483646);
}
function localDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000"))
    fail(400, "INVALID_STAY_INTERVAL");
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value)
    fail(400, "INVALID_STAY_INTERVAL");
  return value;
}
export function interval(from: unknown, to: unknown, calendarWindow = false) {
  const checkIn = localDate(from),
    checkOut = localDate(to);
  if (checkOut <= checkIn || (calendarWindow && stayNights(checkIn, checkOut) > 366))
    fail(400, "INVALID_STAY_INTERVAL");
  return { checkIn, checkOut };
}
/**
 * A request for nights. The count of guests and the version of the rules the guest read are
 * checked here only for their shape; whether a guest's request must carry them, and whether the
 * unit takes that many people, is decided by the service, which knows the unit.
 */
export function requestInput(input: unknown): StayRequestInput {
  const v = object(input, [
    "checkIn",
    "checkOut",
    "requestId",
    "expectedUnitVersion",
    "adults",
    "children",
    "expectedRulesVersion",
  ]);
  // Adults and children come together or not at all.
  if ((v.adults === undefined) !== (v.children === undefined)) invalid();
  let guests: { adults: number; children: number } | undefined;
  if (v.adults !== undefined) {
    guests = {
      adults: integer(v.adults, 1, stayGuestCeiling),
      children: integer(v.children, 0, stayGuestCeiling - 1),
    };
    if (guests.adults + guests.children > stayGuestCeiling) invalid();
  }
  return {
    ...interval(v.checkIn, v.checkOut),
    requestId: uuid(v.requestId),
    expectedUnitVersion: integer(v.expectedUnitVersion, 1, 2147483647),
    ...guests,
    ...(v.expectedRulesVersion === undefined
      ? {}
      : { expectedRulesVersion: integer(v.expectedRulesVersion, 0, 2147483646) }),
  };
}
/** Free text of the business: trimmed, within its length; lines are kept where asked for. */
function optionalText(value: unknown, max: number, lines = false): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") invalid();
  const trimmed = (lines ? value.replace(/\r\n?/g, "\n") : value).trim();
  if (!trimmed) return null;
  // No control characters; a line break only where lines are kept.
  if ((lines ? /[^\P{Cc}\n]/u : /\p{Cc}/u).test(trimmed) || [...trimmed].length > max) invalid();
  return trimmed;
}
function optionalClock(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (!isRuleClock(value)) invalid();
  return value;
}
function optionalChoice<T extends string>(value: unknown, choices: readonly T[]): T | null {
  if (value === null || value === undefined || value === "") return null;
  if (!choices.includes(value as T)) invalid();
  return value as T;
}
/** One of the owner's two forms of rules; every field is optional and empty means "not entered". */
export function rulesInput(input: unknown): StayRulesInput {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const part = (input as Record<string, unknown>).part;
  if (part === "cancellation") {
    const v = object(input, ["part", "expectedVersion", "cancelDays", "cancelNote"]);
    const cancelDays = v.cancelDays === null || v.cancelDays === undefined ? null : v.cancelDays;
    if (cancelDays !== null && !isCancelDays(cancelDays)) invalid();
    const cancelNote = optionalText(v.cancelNote, cancelNoteLength);
    // A note explains a chosen rule; it does not stand alone.
    if (cancelNote && cancelDays === null) invalid();
    return {
      part,
      expectedVersion: integer(v.expectedVersion, 0, 2147483646),
      cancelDays,
      cancelNote,
    };
  }
  if (part !== "house") invalid();
  const v = object(input, [
    "part",
    "expectedVersion",
    "checkInFrom",
    "checkOutUntil",
    "smoking",
    "pets",
    "gatherings",
    "quietFrom",
    "quietUntil",
    "extraRules",
  ]);
  const quietFrom = optionalClock(v.quietFrom);
  const quietUntil = optionalClock(v.quietUntil);
  // Quiet hours are a pair, and a pair of the same hour says nothing.
  if ((quietFrom === null) !== (quietUntil === null) || (quietFrom && quietFrom === quietUntil))
    invalid();
  return {
    part,
    expectedVersion: integer(v.expectedVersion, 0, 2147483646),
    checkInFrom: optionalClock(v.checkInFrom),
    checkOutUntil: optionalClock(v.checkOutUntil),
    smoking: optionalChoice(v.smoking, smokingChoices),
    pets: optionalChoice(v.pets, permissionChoices),
    gatherings: optionalChoice(v.gatherings, permissionChoices),
    quietFrom,
    quietUntil,
    extraRules: optionalText(v.extraRules, extraRulesLength, true),
  };
}
export function decisionInput(input: unknown): StayDecisionInput {
  const v = object(input, ["action", "expectedVersion"]);
  if (v.action !== "approve" && v.action !== "decline" && v.action !== "cancel") invalid();
  return { action: v.action, expectedVersion: integer(v.expectedVersion, 1, 2147483646) };
}
