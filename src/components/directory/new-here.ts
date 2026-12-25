const newHereDays = 15;

/** The app's "Novo": out for less than fifteen days and not yet reviewed; the day it came out. */
export function isNewHere(
  business: {
    publishedAt?: string | null;
    createdAt?: string | null;
    reviews?: { count: number } | null;
  },
  now: Date,
): string | undefined {
  const since = business.publishedAt ?? business.createdAt;
  if (!since || business.reviews?.count) return undefined;
  return now.getTime() - Date.parse(since) < newHereDays * 86_400_000 ? since : undefined;
}
