import { headers } from "next/headers";
import type { Pool } from "pg";
import { cache } from "react";
import type { AccountOverviewFacts } from "../lib/account-overview";
import { greetingName } from "../lib/home-web";
import type { ReelAllowance } from "../lib/reel-allowance";
import { type AccountNavigationProfile, getAccountService } from "./auth/accounts";
import { administrationName } from "./auth/administration";
import { getAuthDatabasePool, getAuthService } from "./auth/service";
import { getMessagingService } from "./messaging";
import { readReelAllowance } from "./reels/service";

/**
 * What the signed-in web home knows of the person (board RacPocetna, 2026-12-03): the name for
 * the greeting, the city of the profile, and the facts behind "Za tebe". Everything is the
 * person's own and read for this request only; a part that cannot be read is left out.
 */
export type HomePerson = {
  id: string;
  kind: AccountNavigationProfile["kind"] | null;
  /** The first word of the account's name; null for the administration's account. */
  firstName: string | null;
  /** The city the person gave on the personal profile. */
  city: string | null;
  /** The account overview (the same facts as the profile's); null when it cannot be read. */
  overview: AccountOverviewFacts | null;
  /** Upcoming appointments, stays and rentals the person asked for, as "Moji termini" lists. */
  upcoming: number;
  /** Opens of the person's businesses since Monday (Sarajevo), from the day counts of 0060. */
  weekViews: number;
  reels: ReelAllowance | null;
  /** The newest unread conversation's name and last words, read only when one is unread. */
  latestUnread: { title: string; body: string; photo?: true } | null;
};

/**
 * One query for what the overview does not carry. The appointment count uses the same
 * conditions as the next appointment (customer-next-appointment.ts); the week starts on Monday
 * on the clock of Sarajevo, as the reels' week does.
 */
export const homePersonFactsSql = `SELECT u.account_kind AS kind, p.city,
  (SELECT count(*)::integer FROM (
     SELECT 1 FROM booking_entry e WHERE e.customer_user_id=u.id AND e.kind='customer'
       AND e.status IN ('requested','confirmed') AND e.starts_at>=now()
     UNION ALL
     SELECT 1 FROM rental_booking r WHERE r.customer_id=u.id AND r.kind='customer'
       AND r.status IN ('requested','confirmed') AND r.starts_at>=now()
     UNION ALL
     SELECT 1 FROM stay_booking s WHERE s.customer_id=u.id AND s.kind='customer'
       AND s.status IN ('requested','confirmed') AND s.check_in>=(now() AT TIME ZONE s.timezone)::date
   ) upcoming) AS upcoming,
  (SELECT COALESCE(sum(v.views),0)::integer FROM business_view_day v
     JOIN directory_business vb ON vb.id=v.business_id
    WHERE vb.owner_user_id=u.id AND vb.deleted_at IS NULL
      AND v.day >= date_trunc('week', clock_timestamp() AT TIME ZONE 'Europe/Sarajevo')::date) AS "weekViews"
  FROM auth_user u LEFT JOIN personal_profile p ON p.user_id=u.id
 WHERE u.id=$1 AND u.erased_at IS NULL`;

async function personFacts(pool: Pick<Pool, "query">, id: string) {
  const row = (
    await pool.query<{
      kind: AccountNavigationProfile["kind"];
      city: string | null;
      upcoming: number;
      weekViews: number;
    }>(homePersonFactsSql, [id])
  ).rows[0];
  if (!row) return null;
  const count = (value: unknown) =>
    Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : 0;
  const city = typeof row.city === "string" && row.city.trim() ? row.city.trim() : null;
  return { kind: row.kind, city, upcoming: count(row.upcoming), weekViews: count(row.weekViews) };
}

/** The newest unread conversation of either inbox, through the messaging service's own rules. */
async function newestUnread(
  requestHeaders: Headers,
  owner: boolean,
): Promise<HomePerson["latestUnread"]> {
  const messaging = getMessagingService();
  if (!messaging) return null;
  const inboxes = owner ? (["personal", "business"] as const) : (["personal"] as const);
  const pages = await Promise.all(
    inboxes.map((inbox) =>
      messaging.list(requestHeaders, { inbox, unread: true }).catch(() => null),
    ),
  );
  const newest = pages
    .flatMap((page) => page?.items ?? [])
    .filter((thread) => thread.unreadCount > 0 && thread.lastMessage)
    .sort(
      (a, b) =>
        Date.parse(b.lastMessage?.createdAt ?? "") - Date.parse(a.lastMessage?.createdAt ?? ""),
    )[0];
  if (!newest?.lastMessage) return null;
  const body = newest.lastMessage.body.replace(/\s+/g, " ").trim();
  if (body) return { title: newest.title, body };
  // A photo without text is named on the card; the photo itself is read only in the conversation.
  return newest.lastMessage.image ? { title: newest.title, body: "", photo: true } : null;
}

/** The signed-in person for this request, or null for a guest or when nothing can be read. */
export const readHomePerson = cache(async (): Promise<HomePerson | null> => {
  const auth = getAuthService();
  const pool = getAuthDatabasePool();
  if (!auth || !pool) return null;
  const requestHeaders = await headers();
  let user: { id: string; name?: string | null } | undefined;
  try {
    user = (await auth.api.getSession({ headers: requestHeaders }))?.user;
  } catch {
    return null;
  }
  if (!user?.id) return null;
  const [overview, facts, reels] = await Promise.all([
    getAccountService()
      ?.overview(requestHeaders)
      .catch(() => null) ?? Promise.resolve(null),
    personFacts(pool, user.id).catch(() => null),
    readReelAllowance(pool, user.id).catch(() => null),
  ]);
  const latestUnread =
    overview && overview.unreadThreads > 0
      ? await newestUnread(requestHeaders, overview.businesses > 0).catch(() => null)
      : null;
  return {
    id: user.id,
    kind: facts?.kind ?? null,
    firstName: greetingName(user.name, administrationName),
    city: facts?.city ?? null,
    overview,
    upcoming: facts?.upcoming ?? 0,
    weekViews: facts?.weekViews ?? 0,
    reels,
    latestUnread,
  };
});
