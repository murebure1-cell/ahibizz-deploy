import type { PoolClient } from "pg";
import { contactBlocked } from "./account-blocks";
import { AccountAccessError } from "./auth/accounts";
import { countAttempt } from "./auth/attempt-limit";

/** New requests of one member in an hour, and the unanswered ones at one business. */
export const requestLimits = { perHour: 20, waitingAtBusiness: 5 };

/**
 * What a member's new request for an appointment, a stay or a vehicle must pass; the three kinds
 * count together. Called in the request's own transaction, after its replay was looked up and with
 * the member's row locked: a repeat is never refused, two requests at once cannot both take the
 * last place, and one refused further on is not counted. The owner's own entries never come here.
 */
export async function admitRequest(
  client: Pick<PoolClient, "query">,
  member: string,
  businessId: string,
  owner: string,
  now: Date,
): Promise<void> {
  if (await contactBlocked(client, member, owner))
    throw new AccountAccessError(409, "MESSAGING_BLOCKED");
  const { rows } = await client.query<{ waiting: number }>(
    `SELECT ((SELECT count(*) FROM booking_entry
        WHERE customer_user_id=$1 AND business_id=$2 AND status='requested' AND ends_at>$3::timestamptz)
      + (SELECT count(*) FROM stay_booking WHERE customer_id=$1 AND business_id=$2
          AND status='requested' AND check_out>($3::timestamptz AT TIME ZONE timezone)::date)
      + (SELECT count(*) FROM rental_booking
          WHERE customer_id=$1 AND business_id=$2 AND status='requested' AND ends_at>$3::timestamptz)
    )::int AS waiting`,
    [member, businessId, now.toISOString()],
  );
  if ((rows[0]?.waiting ?? 0) >= requestLimits.waitingAtBusiness)
    throw new AccountAccessError(409, "TOO_MANY_WAITING_REQUESTS");
  const limit = await countAttempt(client, `booking-request:${member}`, {
    windowSeconds: 3600,
    max: requestLimits.perHour,
  });
  if (!limit.allowed) throw new AccountAccessError(429, "TOO_MANY_REQUESTS", limit.retryAfter);
}
