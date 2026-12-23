/**
 * The rules that turn database facts into the administration's alerts. Only what a row records
 * becomes an alert: there are no članarina payments or periods in the database, so nothing here
 * says a članarina is late or ends (docs/ADMIN.md). A prepared message is offered, never sent.
 */

import { heldReasons } from "./admin-billing";
import { type MessageTemplateId, messageTemplates } from "./admin-messages";
import type { DecisionKind, MembershipRow, PositiveItem, PromotionItem } from "./admin-overview";
import { type PackageId, packageReels } from "./packages";
import type { SystemProblem } from "./system-watch";

export const alertGroups = [
  "sistem",
  "ceka",
  "istice",
  "podaci",
  "clanarina",
  "pozitivno",
] as const;
export type AlertGroup = (typeof alertGroups)[number];

export const alertRules = {
  /** A decision waits too long after two days, a report after one. */
  decisionHours: 48,
  reportHours: 24,
  /** An account that has not confirmed its e-mail after three days. */
  emailDays: 3,
  /** Sponsored placements ending within a week, urgent within two days. */
  promotionDays: 7,
  promotionUrgentDays: 2,
  /** A description shorter than this counts as missing. */
  shortDescription: 80,
} as const;

export type AlertItem = {
  id: string;
  group: AlertGroup;
  title: string;
  detail: string;
  since: string | null;
  /** Urgent items pulse in the danger colour, the others in the warning colour. */
  urgent: boolean;
  businessId: string | null;
  /** A message may be written only to a published business. */
  published: boolean;
  recipient: string | null;
  template: MessageTemplateId | null;
  values: Record<string, string>;
  /** Where the work is done when there is nothing to send. */
  section: (typeof alertSections)[number] | null;
};
const alertSections = ["odluke", "clanarine", "ljudi", "stanje"] as const;

export type MissingFacts = {
  businessId: string;
  title: string;
  ownerName: string;
  hasPin: boolean;
  photos: number;
  descriptionLength: number;
  since: string | null;
};
export type AlertFacts = {
  /** What does not work right now, and the payments held for a person to look at (0132). */
  problems: SystemProblem[];
  held: { id: string; reason: string | null; name: string | null; since: string }[];
  waiting: { kind: DecisionKind; id: string; title: string; since: string }[];
  unconfirmed: { id: string; name: string; since: string }[];
  promotions: (PromotionItem & { published: boolean })[];
  missing: MissingFacts[];
  memberships: MembershipRow[];
  positive: PositiveItem[];
};

const hour = 3_600_000;
const kindNames: Record<DecisionKind, string> = {
  nalog: "Nalog",
  djelatnost: "Djelatnost",
  reel: "Reel",
  prijava: "Prijava",
  investitor: "Investitor",
};
const promotionNames = {
  home: "na naslovnoj",
  nearby: "u blizini",
  category: "u kategoriji",
  banner: "u baneru",
} as const;

/** "1 dan", "3 dana", "5 h": the age a person reads. */
export function ageText(since: string, now: number): string {
  const hours = Math.max(0, Math.floor((now - Date.parse(since)) / hour));
  if (hours < 1) return "upravo";
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 || (days % 10 === 1 && days % 100 !== 11) ? `${days} dan` : `${days} dana`;
}

/** The date a person reads, "2. 12." in Sarajevo, without Bosnian data in Intl. */
export function shortDate(value: string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB-u-nu-latn", {
      timeZone: "Europe/Sarajevo",
      day: "numeric",
      month: "numeric",
    })
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
  return `${Number(parts.day)}. ${Number(parts.month)}.`;
}

/** Whether an account published more Reels than its članarina names (information only). */
export function reelsOver(pkg: PackageId | null, week: number, today: number): boolean {
  if (!pkg) return false;
  const allowed = packageReels(pkg);
  return allowed.per === "week" ? week > allowed.count : today > allowed.count;
}

export function overPackage(row: MembershipRow): string[] {
  const reasons: string[] = [];
  if (row.limit !== null && row.businesses > row.limit)
    reasons.push(`${row.businesses} djelatnosti od dozvoljenih ${row.limit}`);
  if (row.unitsOver > 0)
    reasons.push(
      `${row.unitsOver} ${row.unitsOver % 10 >= 2 && row.unitsOver % 10 <= 4 && (row.unitsOver % 100 < 12 || row.unitsOver % 100 > 14) ? "jedinice" : "jedinica"} iznad članarine`,
    );
  if (reelsOver(row.package, row.reelsThisWeek, row.reelsToday))
    reasons.push(`Reelsi: ${row.reelsThisWeek} ove sedmice, ${row.reelsToday} danas`);
  return reasons;
}

function positiveAlert(item: PositiveItem): AlertItem {
  const template: MessageTemplateId =
    item.kind === "termini"
      ? "termini"
      : item.kind === "rast"
        ? "rast"
        : item.city
          ? "najposjeceniji"
          : "najposjeceniji-kategorija";
  const values: Record<string, string> =
    item.kind === "termini"
      ? { n: String(item.value) }
      : item.kind === "rast"
        ? { p: String(item.percent ?? 0) }
        : { kategorija: item.category, ...(item.city ? { grad: item.city } : {}) };
  return {
    id: `pozitivno:${item.kind}:${item.businessId}`,
    group: "pozitivno",
    title: item.title,
    detail:
      item.kind === "termini"
        ? `Najviše termina ove sedmice: ${item.value}`
        : item.kind === "rast"
          ? `Pregledi +${item.percent} % za 30 dana`
          : `Najposjećeniji: ${item.category}${item.city ? `, ${item.city}` : ""} · ${item.value} pregleda za 7 dana`,
    since: null,
    urgent: false,
    businessId: item.businessId,
    published: true,
    recipient: item.ownerName,
    template,
    values,
    section: null,
  };
}

export function buildAlerts(facts: AlertFacts, now: number): AlertItem[] {
  const plain = {
    since: null,
    urgent: true,
    businessId: null,
    published: false,
    recipient: null,
    template: null,
    values: {},
  };
  const items: AlertItem[] = [
    ...facts.problems.map(
      ({ key, title, detail }): AlertItem => ({
        ...plain,
        id: `sistem:${key}`,
        group: "sistem",
        title,
        detail,
        section: "stanje",
      }),
    ),
    ...facts.held.map(
      ({ id, reason, name, since }): AlertItem => ({
        ...plain,
        id: `uplata:${id}`,
        group: "sistem",
        title: "Uplata čeka provjeru",
        detail: [heldReasons[reason ?? ""] ?? reason ?? "", name ?? ""].filter(Boolean).join(" · "),
        since,
        section: "clanarine",
      }),
    ),
  ];
  for (const row of facts.waiting) {
    const limit = row.kind === "prijava" ? alertRules.reportHours : alertRules.decisionHours;
    const age = (now - Date.parse(row.since)) / hour;
    if (age < limit) continue;
    items.push({
      id: `ceka:${row.kind}:${row.id}`,
      group: "ceka",
      title: row.title,
      detail: `${kindNames[row.kind]} čeka odluku`,
      since: row.since,
      urgent: age >= limit * 2,
      businessId: null,
      published: false,
      recipient: null,
      template: null,
      values: {},
      section: "odluke",
    });
  }
  for (const row of facts.unconfirmed) {
    if (now - Date.parse(row.since) < alertRules.emailDays * 24 * hour) continue;
    items.push({
      id: `email:${row.id}`,
      group: "ceka",
      title: row.name,
      detail: "Email naloga još nije potvrđen",
      since: row.since,
      urgent: false,
      businessId: null,
      published: false,
      recipient: null,
      template: null,
      values: {},
      section: "ljudi",
    });
  }
  for (const row of facts.promotions) {
    const left = Date.parse(row.endsAt) - now;
    if (left <= 0 || left > alertRules.promotionDays * 24 * hour) continue;
    items.push({
      id: `istice:${row.id}`,
      group: "istice",
      title: row.title,
      detail: `Isticanje ${promotionNames[row.kind]} ističe ${shortDate(row.endsAt)}`,
      since: null,
      urgent: left <= alertRules.promotionUrgentDays * 24 * hour,
      businessId: row.businessId,
      published: row.published,
      recipient: row.ownerName,
      template: "isticanje",
      // The template ends the date with its own full stop.
      values: { datum: shortDate(row.endsAt).replace(/[.]$/, "") },
      section: null,
    });
  }
  for (const row of facts.missing) {
    const gaps = [
      ...(row.hasPin ? [] : ["nema tačke na mapi"]),
      ...(row.photos === 0 ? ["nema slika"] : []),
      ...(row.descriptionLength < alertRules.shortDescription
        ? [row.descriptionLength === 0 ? "nema opisa" : `opis ${row.descriptionLength} znakova`]
        : []),
    ];
    if (!gaps.length) continue;
    items.push({
      id: `podaci:${row.businessId}`,
      group: "podaci",
      title: row.title,
      detail: `Objavljeno, ali ${gaps.join(", ")}`,
      since: row.since,
      urgent: false,
      businessId: row.businessId,
      published: true,
      recipient: row.ownerName,
      template: row.hasPin ? "dopuna" : "mapa",
      values: {},
      section: null,
    });
  }
  for (const row of facts.memberships) {
    const reasons = overPackage(row);
    if (!reasons.length) continue;
    items.push({
      id: `clanarina:${row.userId}`,
      group: "clanarina",
      title: row.name,
      detail: `Iznad članarine: ${reasons.join(" · ")}`,
      since: null,
      urgent: false,
      businessId: null,
      published: false,
      recipient: null,
      template: null,
      values: {},
      section: "clanarine",
    });
  }
  for (const item of facts.positive) items.push(positiveAlert(item));
  const order = (item: AlertItem) => alertGroups.indexOf(item.group);
  return items.sort(
    (a, b) =>
      Number(b.urgent) - Number(a.urgent) ||
      order(a) - order(b) ||
      (a.since && b.since ? Date.parse(a.since) - Date.parse(b.since) : 0),
  );
}

/** What waits for attention: everything except the good news. */
export function attentionCount(items: readonly AlertItem[]): number {
  return items.filter((item) => item.group !== "pozitivno").length;
}

function bad(): never {
  throw new Error("invalid_admin_alerts");
}
/** The alerts as the server sends them; anything else is refused. */
export function readAdminAlerts(value: unknown): AlertItem[] {
  if (!Array.isArray(value) || value.length > 1000) bad();
  return value.map((entry) => {
    const keys = [
      "id",
      "group",
      "title",
      "detail",
      "since",
      "urgent",
      "businessId",
      "published",
      "recipient",
      "template",
      "values",
      "section",
    ];
    if (
      !entry ||
      typeof entry !== "object" ||
      Object.keys(entry).length !== keys.length ||
      keys.some((key) => !Object.hasOwn(entry, key))
    )
      bad();
    const row = entry as AlertItem;
    if (
      typeof row.id !== "string" ||
      !(alertGroups as readonly string[]).includes(row.group) ||
      typeof row.title !== "string" ||
      typeof row.detail !== "string" ||
      (row.since !== null && !Number.isFinite(Date.parse(row.since))) ||
      typeof row.urgent !== "boolean" ||
      typeof row.published !== "boolean" ||
      (row.businessId !== null && typeof row.businessId !== "string") ||
      (row.recipient !== null && typeof row.recipient !== "string") ||
      (row.template !== null && !Object.hasOwn(messageTemplates, row.template)) ||
      !row.values ||
      typeof row.values !== "object" ||
      Object.values(row.values).some((value) => typeof value !== "string") ||
      (row.section !== null && !alertSections.includes(row.section)) ||
      (row.template !== null && (!row.businessId || !row.recipient))
    )
      bad();
    return row;
  });
}
