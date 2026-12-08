import { msg } from "./i18n/translate";

/**
 * Bedževi, as drawn: earned by what a person does on AhiBizz. They are never bought and never
 * come with a package. Each is counted from what the database already holds; two drawn badges
 * ("Brz odgovor", "Čuvar zajednice") are left out until there is an honest way to count them.
 */
export type BadgeCounts = {
  /** Place among all accounts by the day of joining, 1 for the first. */
  rank: number;
  joinedAt: string;
  /** A photo, a description and a town on the personal profile. */
  profileComplete: boolean;
  reviews: number;
  reviewedCategories: number;
  /** The most people who saved one of the person's own businesses. */
  saves: number;
  /** One of the person's businesses averages 4.7 or more over at least 20 reviews. */
  topRated: boolean;
  /** Appointments the person asked for through AhiBizz that were held. */
  visits: number;
};

export type Badge = {
  id: "early" | "profile" | "reviewer" | "guide" | "favourite" | "year" | "top" | "punctual";
  earned: boolean;
  /** How far along, for badges that are counted; absent for yes-or-no badges. */
  progress?: number;
  goal?: number;
};

const counted = (id: Badge["id"], progress: number, goal: number): Badge => ({
  id,
  earned: progress >= goal,
  progress: Math.min(progress, goal),
  goal,
});

export function badgesFrom(counts: BadgeCounts, now = new Date()): Badge[] {
  const year = new Date(counts.joinedAt);
  year.setUTCFullYear(year.getUTCFullYear() + 1);
  return [
    { id: "early", earned: counts.rank >= 1 && counts.rank <= 1000 },
    { id: "profile", earned: counts.profileComplete },
    counted("reviewer", counts.reviews, 10),
    counted("guide", counts.reviewedCategories, 5),
    counted("favourite", counts.saves, 50),
    { id: "year", earned: year.getTime() <= now.getTime() },
    { id: "top", earned: counts.topRated },
    counted("punctual", counts.visits, 20),
  ];
}

/**
 * "Top ocjena" for one business, by the server's rule: an average of 4.7 or more over at least 20
 * reviews (in whole numbers, so 4.7 is never missed by a rounding).
 */
export const topRated = (summary?: { count: number; sum: number }) =>
  Boolean(summary && summary.count >= 20 && summary.sum * 10 >= 47 * summary.count);

/** A badge's metal: gold for honour, silver for work on the platform, purple for what is earned. */
export type BadgeMetal = "gold" | "silver" | "purple";

/** How each badge reads and looks (board "Bedževi", 2026-12-07): name, rule, metal, icon path. */
export const badgeLook: Record<
  Badge["id"],
  { name: string; rule: string; metal: BadgeMetal; icon: string }
> = {
  early: {
    name: msg("Rani član"),
    rule: msg("Među prvih 1.000 naloga."),
    metal: "gold",
    icon: "M5 21V4M5 5h11l-2 4 2 4H5",
  },
  year: {
    name: msg("Godina s nama"),
    rule: msg("Godinu dana na AhiBizzu."),
    metal: "gold",
    icon: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  },
  top: {
    name: msg("Top ocjena"),
    rule: msg("Prosjek 4,7 uz najmanje 20 recenzija."),
    metal: "gold",
    icon: "m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8Z",
  },
  profile: {
    name: msg("Potpun profil"),
    rule: msg("Slika, opis i grad na profilu."),
    metal: "purple",
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  },
  reviewer: {
    name: msg("Recenzent"),
    rule: msg("10 napisanih recenzija."),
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
