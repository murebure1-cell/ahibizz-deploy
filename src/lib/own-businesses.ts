import type { DirectoryBusiness } from "../server/directory/types";
import { bosnianForm, msg, type Translate } from "./i18n/translate";
import {
  type ReelAllowance,
  readReelAllowance,
  reelAllowanceSpentText,
  reelsLeft,
} from "./reel-allowance";
import type { ReviewSummary } from "./reviews";

/** Beside the member's own list of businesses: "Moje djelatnosti" on a computer. */
export type OwnBusinesses = {
  published: number;
  /** Drafts, those sent for review among them. */
  drafts: number;
  archived: number;
  /** Offers of published businesses that run today. */
  offers: number;
  /** The reviews of all published businesses together. */
  reviews: ReviewSummary;
  reels: ReelAllowance;
};

/** Null for an answer without them or with a malformed one: the screen then leaves them out. */
export function readOwnBusinesses(value: unknown): OwnBusinesses | null {
  const row = (value ?? {}) as Record<string, unknown>;
  const reviews = (row.reviews ?? {}) as Record<string, unknown>;
  const counts = [row.published, row.drafts, row.archived, row.offers, reviews.count, reviews.sum];
  return counts.every((count) => Number.isSafeInteger(count) && (count as number) >= 0) &&
    readReelAllowance(row.reels)
    ? (row as OwnBusinesses)
    : null;
}

/** "Ostala su ti 2 ove sedmice". */
export function reelsLeftLine(t: Translate, allowance: ReelAllowance): string {
  const count = reelsLeft(allowance);
  if (count === null) return t("Reelove objavljuješ bez ograničenja.");
  if (count === 0) return t(reelAllowanceSpentText(allowance.period));
  if (allowance.period === "day") return t("Danas možeš objaviti {count} reel", { count });
  return t(
    bosnianForm(
      count,
      msg("Ostao ti je {count} ove sedmice"),
      msg("Ostala su ti {count} ove sedmice"),
      msg("Ostalo ti je {count} ove sedmice"),
    ),
    { count },
  );
}

/** Where a business stands, in one word; a tone only for what waits or is stopped. */
export function ownBusinessState(
  business: Pick<DirectoryBusiness, "status" | "suspended" | "editorialRevision" | "pendingMedia">,
): { text: string; tone?: "warn" | "danger" } {
  if (business.suspended === true) return { text: msg("Suspendovana"), tone: "danger" };
  switch (business.status) {
    case "published":
      return business.editorialRevision || business.pendingMedia
        ? { text: msg("Izmjene čekaju pregled"), tone: "warn" }
        : { text: msg("Objavljena") };
    case "pending":
      return { text: msg("Na pregledu"), tone: "warn" };
    case "draft":
      return { text: msg("Nacrt") };
    case "archived":
      return { text: msg("Arhivirana") };
  }
}
