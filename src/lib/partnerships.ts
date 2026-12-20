/**
 * Saradnje i ocjena partnera (docs/PROIZVOD.md 9d): what a partnership and a partner rating
 * hold and how the input is checked. Shared by the server and any screen that sends them;
 * migration 0113 checks the same bounds again. Nothing here depends on a membership, nothing
 * grants a mark, and a partner rating never enters the customer-review average.
 */
import { msg } from "./i18n/translate";
import { boundedText, JobInputError, jobObject, jobUuid, readExpectedVersion } from "./jobs";

/** What my business is in the partnership. */
export const partnershipRoles = ["buyer", "supplier"] as const;
export type PartnershipRole = (typeof partnershipRoles)[number];
export const partnershipStatuses = ["pending", "confirmed", "declined", "ended"] as const;
export type PartnershipStatus = (typeof partnershipStatuses)[number];
export const partnerGrades = ["quality", "reliability", "delivery", "communication"] as const;
export type PartnerGrade = (typeof partnerGrades)[number];

export const partnershipLimits = {
  items: [1, 6],
  item: [2, 40],
  comment: 500,
  /** Proposals one account may send in a day, and one pair of businesses may see in `pairDays`. */
  proposalsPerDay: 20,
  proposalsPerPair: 3,
  pairDays: 30,
  /** Hours between two notifications of one pending proposal ("Podsjeti"). */
  remindHours: 24,
  /** Partners shown in each public group. */
  listed: 100,
  pageSize: 20,
} as const;

/** The group a partnership stands in on the owner's screen. */
export const partnershipRoleLabel: Record<PartnershipRole, string> = {
  supplier: msg("Kupuju od nas"),
  buyer: msg("Mi kupujemo od"),
};
export const partnershipStatusLabel: Record<PartnershipStatus, string> = {
  pending: msg("Čeka potvrdu"),
  confirmed: msg("Potvrđena saradnja"),
  declined: msg("Odbijena saradnja"),
  ended: msg("Završena saradnja"),
};

export type PartnershipInput = {
  partnerBusinessId: string;
  role: PartnershipRole;
  items: string[];
};
export type PartnerRatingInput = Record<PartnerGrade, number> & {
  expectedVersion: number;
  recommends: boolean;
  comment: string | null;
};

const bad = (field: string): never => {
  throw new JobInputError(field);
};

export function readPartnershipInput(input: unknown): PartnershipInput {
  const v = jobObject(input, ["partnerBusinessId", "role", "items"]);
  if (typeof v.partnerBusinessId !== "string" || !jobUuid.test(v.partnerBusinessId))
    bad("partnerBusinessId");
  if (!partnershipRoles.includes(v.role as PartnershipRole)) bad("role");
  const [least, most] = partnershipLimits.items;
  if (!Array.isArray(v.items) || v.items.length < least || v.items.length > most) bad("items");
  return {
    partnerBusinessId: (v.partnerBusinessId as string).toLowerCase(),
    role: v.role as PartnershipRole,
    items: (v.items as unknown[]).map(
      (item) => boundedText(item, "items", ...partnershipLimits.item) as string,
    ),
  };
}

export function readPartnerRatingInput(input: unknown): PartnerRatingInput {
  const v = jobObject(input, ["expectedVersion", ...partnerGrades, "recommends", "comment"]);
  for (const grade of partnerGrades) {
    const value = v[grade];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 5) bad(grade);
  }
  if (typeof v.recommends !== "boolean") bad("recommends");
  return {
    expectedVersion: readExpectedVersion({ expectedVersion: v.expectedVersion }, 0),
    quality: v.quality as number,
    reliability: v.reliability as number,
    delivery: v.delivery as number,
    communication: v.communication as number,
    recommends: v.recommends as boolean,
    comment: boundedText(v.comment, "comment", 0, partnershipLimits.comment),
  };
}

/** The stars of one rating: the mean of its four grades, one decimal. */
export const partnerStars = (rating: Record<PartnerGrade, number>) =>
  Math.round((partnerGrades.reduce((sum, grade) => sum + rating[grade], 0) / 4) * 10) / 10;

/** A reported rating is named "<partnership id>_<rater business id>". */
export function partnerRatingReference(reference: string): [string, string] | null {
  const [partnership, rater, more] = reference.split("_");
  return partnership?.length === 36 &&
    rater?.length === 36 &&
    more === undefined &&
    jobUuid.test(partnership) &&
    jobUuid.test(rater)
    ? [partnership, rater]
    : null;
}
