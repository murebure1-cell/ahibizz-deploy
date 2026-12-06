import { openingState } from "../../lib/opening";
import { packageFreeMonths } from "../../lib/packages";
import { type BillingConfig, billingConfiguration } from "./config";

type Query = {
  query(text: string, values?: unknown[]): Promise<{ rows: unknown[] }>;
};

/**
 * Basic's free first year for every member (owner's default D2: it starts at the first sign-in
 * with the app open). One row per account in `account_free_period`, written once and never
 * moved. No card is asked for it and nothing is charged.
 *
 * Only while web billing is on (the owner's decision of 2026-12-05): with billing off nothing is
 * written and the app is as it was, also after the opening. The pre-registered person's own rule
 * (below) does not depend on billing and is not touched here.
 *
 * While the app is closed nothing starts. A pre-registered person's term is written first by
 * `recordFirstAccess` (migration 0078); this call then finds the row and leaves it.
 */
export async function startFreeTerm(
  database: Query,
  userId: string,
  closed: () => boolean = () => openingState(process.env.AHIBIZZ_OPENING_AT, Date.now()).closed,
  billing: BillingConfig | null = billingConfiguration(),
): Promise<void> {
  if (!billing || closed()) return;
  await database.query(
    `INSERT INTO account_free_period (user_id, package, started_at, free_until, source)
     SELECT u.id, 'basic', now(), now() + make_interval(months => $2::int), 'first-access'
       FROM auth_user u
      WHERE u.id=$1 AND u.role='member' AND COALESCE(u.founder,false)=false
        AND u.approval='approved' AND u."emailVerified" AND u.erased_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM account_package p
                         WHERE p.user_id=u.id AND p.package<>'basic')
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, packageFreeMonths("basic")],
  );
}

/** The statuses of a subscription that Dodo still keeps alive. */
export const liveSubscriptionStatuses = ["pending", "active", "past_due", "on_hold", "paused"];

/**
 * Whether the account's free Basic year ended unpaid: it holds Basic, its lapse day has come
 * (`billing_free_term`, written with the 7-day reminder, never sooner than 7 days after it), and
 * no subscription of this mode gives a package or is still alive. A lapsed account keeps
 * everything it has; it only cannot add a business, a room or a vehicle until it pays.
 */
export async function accountLapsed(
  client: Query,
  userId: string,
  config: BillingConfig,
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM auth_user u
      WHERE u.id=$1 AND u.role='member' AND COALESCE(u.founder,false)=false
        AND COALESCE((SELECT package FROM account_package p WHERE p.user_id=u.id),'basic')='basic'
        AND EXISTS (SELECT 1 FROM billing_free_term t WHERE t.user_id=u.id AND t.lapses_at<=now())
        AND NOT EXISTS (SELECT 1 FROM billing_subscription s WHERE s.user_id=u.id AND s.mode=$2
                          AND (s.granted OR s.status=ANY($3::text[])))`,
    [userId, config.mode, liveSubscriptionStatuses],
  );
  return result.rows.length > 0;
}
