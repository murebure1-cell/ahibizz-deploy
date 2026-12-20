import { msg } from "./i18n/translate";

/**
 * Bedževi, as drawn: earned by what a person does on AhiBizz. They are never bought and never
 * come with a package. Each is counted from what the database already holds, live and unstored.
 * The badges of a business (9b: levels, a daily count, a month of grace) are at the end of this file.
 */
export type BadgeCounts = {
  /** Place among the approved accounts by the day of joining, 1 for the first; 0 when not approved. */
  rank: number;
  joinedAt: string;
  /** A photo, a description and a town on the personal profile. */
  profileComplete: boolean;
  reviews: number;
  reviewedCategories: number;
  /** The most people who saved one of the person's own businesses. */
  saves: number;
  /** Appointments the person asked for through AhiBizz that were held. */
  visits: number;
};

export type Badge = {
  id: "early" | "profile" | "reviewer" | "guide" | "favourite" | "year" | "punctual";
  earned: boolean;
  /** The level held, for a badge that has levels; absent below bronze. */
  level?: BadgeLevel;
  /** How far along, for badges that are counted; absent for yes-or-no badges. */
  progress?: number;
  goal?: number;
  /** When it was earned, for a badge earned on a day ("Godina s nama": the first anniversary). */
  earnedAt?: string;
};

const counted = (id: Badge["id"], progress: number, goal: number): Badge => ({
  id,
  earned: progress >= goal,
  progress: Math.min(progress, goal),
  goal,
});

export const badgeLevels = ["bronze", "silver", "gold"] as const;
export type BadgeLevel = (typeof badgeLevels)[number];
/** "Recenzent" (9b): bronze at 3 reviews, silver at 10, gold at 25. */
export const reviewerLevels = [3, 10, 25] as const;

function reviewer(reviews: number): Badge {
  const held = reviewerLevels.filter((need) => reviews >= need).length;
  const goal = reviewerLevels[Math.min(held, 2)] as number;
  return {
    id: "reviewer",
    earned: held > 0,
    ...(held ? { level: badgeLevels[held - 1] } : {}),
    progress: Math.min(reviews, goal),
    goal,
  };
}

/** "Godina s nama": whole days since joining out of 365, earned on the first anniversary. */
function yearWithUs(joined: Date, anniversary: Date, now: Date): Badge {
  if (anniversary.getTime() <= now.getTime())
    return {
      id: "year",
      earned: true,
      progress: 365,
      goal: 365,
      earnedAt: anniversary.toISOString(),
    };
  // A leap year has 366 days: the count stops at 364 until the anniversary itself.
  const days = Math.floor((now.getTime() - joined.getTime()) / 86_400_000);
  return { id: "year", earned: false, progress: Math.max(0, Math.min(days, 364)), goal: 365 };
}

export function badgesFrom(counts: BadgeCounts, now = new Date()): Badge[] {
  const year = new Date(counts.joinedAt);
  year.setUTCFullYear(year.getUTCFullYear() + 1);
  return [
    { id: "early", earned: counts.rank >= 1 && counts.rank <= 1000 },
    { id: "profile", earned: counts.profileComplete },
    reviewer(counts.reviews),
    counted("guide", counts.reviewedCategories, 5),
    counted("favourite", counts.saves, 50),
    yearWithUs(new Date(counts.joinedAt), year, now),
    counted("punctual", counts.visits, 20),
  ];
}

/**
 * "Top ocjena" on a business card of the website: an average of 4.7 or more over at least 20
 * reviews (in whole numbers, so 4.7 is never missed by a rounding). A mark of the card only: it
 * is no longer a member badge (9b), and the stored business badges are below.
 */
export const topRated = (summary?: { count: number; sum: number }) =>
  Boolean(summary && summary.count >= 20 && summary.sum * 10 >= 47 * summary.count);
export const topRatedLook = {
  name: msg("Top ocjena"),
  icon: "m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8Z",
};

/** A badge's metal: gold for honour, silver for work on the platform, purple for what is earned. */
export type BadgeMetal = "gold" | "silver" | "purple";

/** How each badge reads and looks (board "Bedževi", 2026-12-07): name, rule, metal, icon path. */
export const badgeLook: Record<
  Badge["id"],
  { name: string; rule: string; metal: BadgeMetal; icon: string }
> = {
  early: {
    name: msg("Rani član"),
    rule: msg("Među prvih 1.000 odobrenih naloga."),
    metal: "gold",
    icon: "M5 21V4M5 5h11l-2 4 2 4H5",
  },
  year: {
    name: msg("Godina s nama"),
    rule: msg("Godinu dana na AhiBizzu."),
    metal: "gold",
    icon: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  },
  profile: {
    name: msg("Potpun profil"),
    rule: msg("Slika, opis i grad na profilu."),
    metal: "purple",
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  },
  reviewer: {
    name: msg("Recenzent"),
    rule: msg("3 recenzije za bronzu, 10 za srebro, 25 za zlato."),
    metal: "purple",
    icon: "M4 20h4L19 9l-4-4L4 16ZM13 7l4 4",
  },
  guide: {
    name: msg("Vodič kroz grad"),
    rule: msg("Ocjene u 5 kategorija."),
    metal: "purple",
    icon: "M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  },
  favourite: {
    name: msg("Omiljen"),
    rule: msg("50 ljudi sačuvalo tvoju djelatnost."),
    metal: "purple",
    icon: "M20.5 5.5a5 5 0 0 0-7.3 0L12 6.7l-1.2-1.2a5 5 0 0 0-7.3 7L12 21l8.5-8.5a5 5 0 0 0 0-7Z",
  },
  punctual: {
    name: msg("Tačan kao sat"),
    rule: msg("20 održanih termina."),
    metal: "purple",
    icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  },
};

/**
 * Bedževi djelatnosti (docs/PROIZVOD.md 9b, migrations 0114 and 0115): counted once a day and
 * stored. A badge is never bought, never comes with a membership or a sponsored place, and is
 * neither a verification nor Halal.
 */
export const businessBadgeIds = [
  "top_reviews",
  "fast_reply",
  "top_partnerships",
  "on_time",
  "loved",
  "most_visited",
] as const;
export type BusinessBadgeId = (typeof businessBadgeIds)[number];
/** The badges the daily run counts and the owner's screen lists: every one that is drawn. */
export const builtBusinessBadges: readonly BusinessBadgeId[] = businessBadgeIds;
/** The badges with three levels; "Najposjećenija" has gold only and is held a month at a time. */
type LevelledBadge = Exclude<BusinessBadgeId, "most_visited">;

/**
 * The unique visitors of one calendar month on Sarajevo's clock ("YYYY-MM"): signed-in members,
 * each once. `place` is among the businesses of the same town and category (equal counts share a
 * place), `top` the count of the first.
 */
export type MonthVisitors = { month: string; visitors: number; place: number; top: number };

/** What one business is measured by; every figure is counted by src/server/badges/figures.ts. */
export type BusinessFigures = {
  /** Confirmed reviews of the last 12 months: the sum of their grades and how many. */
  reviewSum: number;
  reviewCount: number;
  /** Median minutes to the first answer over the last 30 days; null with no inquiry. */
  medianMinutes: number | null;
  inquiries: number;
  /** Distinct partners that recommend it on a confirmed partnership. */
  partners: number;
  /** Appointments held since its own last cancellation of a confirmed one. */
  held: number;
  /** Distinct members who have it saved. */
  saves: number;
  /** The last whole month, which decides "Najposjećenija"; null with no visitor or no town. */
  visited: MonthVisitors | null;
  /** The running month: the way to the next award. */
  visiting: MonthVisitors | null;
};
export const noBusinessFigures: BusinessFigures = {
  reviewSum: 0,
  reviewCount: 0,
  medianMinutes: null,
  inquiries: 0,
  partners: 0,
  held: 0,
  saves: 0,
  visited: null,
  visiting: null,
};

/**
 * Bronze, silver, gold. Reviews: [average in tenths, count]; answers: minutes; visits: the place
 * in the town and category (gold only); the rest: a count.
 */
export const businessBadgeThresholds = {
  top_reviews: [
    [45, 10],
    [47, 40],
    [48, 100],
  ],
  fast_reply: [1440, 240, 60],
  top_partnerships: [3, 10, 20],
  on_time: [25, 50, 100],
  loved: [50, 200, 500],
  most_visited: [null, null, 1],
} as const;
/** "Brz odgovor" is not counted under this many inquiries in 30 days. */
export const fastReplyInquiries = 10;

const countOf = (badge: LevelledBadge, figures: BusinessFigures) =>
  badge === "top_partnerships"
    ? figures.partners
    : badge === "on_time"
      ? figures.held
      : figures.saves;

/** How far the figures are towards one level, where 1 or more means it is reached. */
function share(badge: LevelledBadge, figures: BusinessFigures, level: number): number {
  if (badge === "top_reviews") {
    const [tenths, count] = businessBadgeThresholds.top_reviews[level] as readonly [number, number];
    if (!figures.reviewCount) return 0;
    // Whole numbers decide, so 4.7 is never missed by a rounding.
    const average =
      figures.reviewSum * 10 >= tenths * figures.reviewCount
        ? 1
        : (figures.reviewSum * 10) / (tenths * figures.reviewCount);
    return Math.min(average, figures.reviewCount / count);
  }
  if (badge === "fast_reply") {
    const minutes = businessBadgeThresholds.fast_reply[level] as number;
    if (figures.medianMinutes === null) return 0;
    const speed = figures.medianMinutes <= minutes ? 1 : minutes / figures.medianMinutes;
    return Math.min(speed, figures.inquiries / fastReplyInquiries);
  }
  return countOf(badge, figures) / (businessBadgeThresholds[badge][level] as number);
}

/** The level the figures reach today; null below bronze. */
export function businessBadgeLevel(
  badge: BusinessBadgeId,
  figures: BusinessFigures,
): BadgeLevel | null {
  if (badge === "most_visited")
    return figures.visited?.place === businessBadgeThresholds.most_visited[2] ? "gold" : null;
  const reached = badgeLevels.filter((_, level) => share(badge, figures, level) >= 1).length;
  return reached ? (badgeLevels[reached - 1] as BadgeLevel) : null;
}

/** The level after the one held, if there is one; "Najposjećenija" has gold only. */
export const nextBusinessBadgeLevel = (
  badge: BusinessBadgeId,
  held?: BadgeLevel,
): BadgeLevel | undefined =>
  badge === "most_visited"
    ? held
      ? undefined
      : "gold"
    : badgeLevels[badgeLevels.indexOf(held as BadgeLevel) + 1];

/** The way to one level in whole percent: 0 to 99, never 100 (a reached level is an award). */
export function businessBadgePercent(
  badge: BusinessBadgeId,
  figures: BusinessFigures,
  level: BadgeLevel,
): number {
  // "Najposjećenija": this month's visitors against the first of its town and category.
  const part =
    badge === "most_visited"
      ? figures.visiting
        ? figures.visiting.visitors / figures.visiting.top
        : 0
      : share(badge, figures, badgeLevels.indexOf(level));
  return Math.max(0, Math.min(99, Math.floor(part * 100)));
}

/**
 * The figures of one badge as the app reads them (`value` in the contract). `ahead`: for the way
 * to the next level, where "Najposjećenija" reads the running month and not the last whole one.
 */
export function businessBadgeValue(
  badge: BusinessBadgeId,
  figures: BusinessFigures,
  ahead = false,
) {
  if (badge === "most_visited") {
    const month = ahead ? figures.visiting : figures.visited;
    return {
      month: month?.month ?? null,
      visitors: month?.visitors ?? 0,
      place: month?.place ?? null,
    };
  }
  if (badge === "top_reviews")
    return {
      average: figures.reviewCount
        ? Math.round((figures.reviewSum * 10) / figures.reviewCount) / 10
        : null,
      count: figures.reviewCount,
    };
  if (badge === "fast_reply")
    return { medianMinutes: figures.medianMinutes, inquiries: figures.inquiries };
  return { count: countOf(badge, figures) };
}
/** A held badge on a public business: `badges` of the directory's business object. */
export type BusinessBadgeHeld = { id: BusinessBadgeId; level: BadgeLevel };
