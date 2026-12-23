import type { AdminMenuItem } from "./admin-navigation";

/**
 * What waits for the administration, and the item of the menu whose number it adds to. Danas shows
 * them all together. The phone app reads the first five by these names.
 */
export const adminQueues = {
  accounts: "members",
  businesses: "businesses",
  reports: "rules",
  investors: "members",
  reels: "content",
  reviews: "rules",
  moderation: "rules",
  payments: "numbers",
  banners: "numbers",
} as const satisfies Record<string, AdminMenuItem>;

export type AdminQueueId = keyof typeof adminQueues;
export type AdminTodayRow = { id: AdminQueueId; count: number; oldestAt: string | null };
export type AdminCounts = Record<AdminQueueId, number>;

/** The whole lists whose number stands beside their part of the menu. */
export const adminLists = ["members", "preregistrations", "investors"] as const;
export type AdminListId = (typeof adminLists)[number];
/** What the frame shows on every screen: what waits, how long the lists are, what is broken. */
export type AdminNow = {
  counts: AdminCounts;
  lists: Record<AdminListId, number>;
  problems: number;
};

/** A strict reader: a missing or malformed number is an error, never a zero. */
export function numbers<Id extends string>(value: unknown, ids: readonly Id[]): Record<Id, number> {
  const row = (value ?? {}) as Record<string, unknown>;
  for (const id of ids)
    if (!Number.isSafeInteger(row[id]) || (row[id] as number) < 0)
      throw new Error("Invalid administration counts");
  return row as Record<Id, number>;
}
export function readAdminNow(value: unknown): AdminNow {
  const { queues, lists, problems } = (value ?? {}) as Record<string, unknown>;
  if (!Array.isArray(queues)) throw new Error("Invalid administration counts");
  return {
    counts: numbers(
      Object.fromEntries(
        queues.map((row: { id?: unknown; count?: unknown } | null) => [row?.id, row?.count]),
      ),
      Object.keys(adminQueues) as AdminQueueId[],
    ),
    lists: numbers(lists, adminLists),
    ...numbers({ problems }, ["problems"]),
  };
}

/** The number beside an item of the menu; Danas is everything that waits, "Više" what it holds. */
export function adminItemCount(counts: AdminCounts, item: AdminMenuItem): number {
  let sum = 0;
  for (const [id, home] of Object.entries(adminQueues) as [AdminQueueId, AdminMenuItem][])
    if (
      item === "today" ||
      home === item ||
      (item === "more" && (home === "numbers" || home === "content" || home === "system"))
    )
      sum += counts[id];
  return sum;
}
