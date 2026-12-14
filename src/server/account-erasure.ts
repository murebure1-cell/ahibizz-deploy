import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { AccountAccessError, accountTransaction, createAccountAccess } from "./auth/accounts";
import { type AuthService, getAuthDatabasePool, getAuthService } from "./auth/service";
import { type BillingConfig, billingConfiguration } from "./billing/config";
import { queueNotice } from "./notice-mail";

const requestIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * The erasure itself, for a caller that has locked the account's row, checked who asks and made
 * sure no business of the account is left unremoved: the identity is replaced, the account's
 * own content goes, and a receipt stays. The pre-registration screen erases an account that
 * never signed in through the same statements (src/server/preregistration/service.ts).
 *
 * The marks of a pre-registration (migration 0068) are kept: they hold no name and no address,
 * and they are what stops a repeated import from bringing the erased person back.
 */
let billingTables: boolean | undefined;
/** Forgets what was learned about the billing tables; for tests. */
export function forgetBillingTables() {
  billingTables = undefined;
}
/** Whether this database has the billing tables. Asked once per process. */
async function billingTablesExist(client: Pick<PoolClient, "query">): Promise<boolean> {
  if (billingTables === undefined) {
    const result = await client.query<{ present: boolean }>(
      "SELECT to_regclass('billing_customer') IS NOT NULL AS present",
    );
    billingTables = result.rows[0]?.present === true;
  }
  return billingTables;
}

export async function eraseAccountRows(
  client: PoolClient,
  target: { id: string; email: string },
  requestId: string,
  operatorId: string,
  billing: BillingConfig | null = billingConfiguration(),
) {
  // An account that Dodo still charges is not erased: the subscription is cancelled in the Dodo
  // dashboard first (migration 0079).
  // Only while billing is on, and only for the current mode: with billing off nothing is charged
  // through here, so nothing stands in the way.
  if (billing) {
    const charged = await client.query(
      `SELECT 1 FROM billing_subscription WHERE user_id=$1 AND mode=$2
         AND status IN ('pending','active','past_due','on_hold','paused') LIMIT 1`,
      [target.id, billing.mode],
    );
    if (charged.rowCount) throw new AccountAccessError(409, "SUBSCRIPTION_ACTIVE");
  }
  await client.query(
    `UPDATE auth_user SET name='Obrisan nalog',email=$2,"emailVerified"=false,
         image=NULL,profile_verified=false,approval='suspended',
         erased_at=clock_timestamp(),"updatedAt"=clock_timestamp() WHERE id=$1`,
    [target.id, `erased-${randomUUID()}@ahibizz.invalid`],
  );
  await client.query("SELECT erase_account_content($1,$2)", [target.id, target.email]);
  // Pictures in messages (migration 0096). Those of sent messages went with the text above (a
  // trigger on the redaction); this also takes whatever the account uploaded and never sent.
  await client.query("DELETE FROM message_image WHERE uploader_user_id=$1", [target.id]);
  // The phones the native app registered for push (migration 0081).
  await client.query("DELETE FROM native_push_device WHERE user_id=$1", [target.id]);
  // Posts prepared for AhiBizz's networks (migration 0087), published or not.
  await client.query("DELETE FROM social_post WHERE account_id=$1", [target.id]);
  // Which announcement of "Novosti u aplikaciji" the account closed last (migration 0097).
  await client.query("DELETE FROM app_news_seen WHERE user_id=$1", [target.id]);
  // The package and the notes about it belong to the erased account.
  await client.query("DELETE FROM account_package_decision WHERE user_id=$1", [target.id]);
  await client.query("DELETE FROM account_package WHERE user_id=$1", [target.id]);
  // Billing keeps orders, subscriptions, payments, refunds, periods and ledger entries: they hold
  // no name and no address. What could point at the person goes.
  // Whether billing is on now does not matter: if it ever was, the person's card brand and last
  // four, Dodo customer id and event bodies are here, and they go. Only a database that never
  // got the billing tables (migration 0079) is left exactly as before.
  if (await billingTablesExist(client)) {
    await client.query("DELETE FROM billing_free_term WHERE user_id=$1", [target.id]);
    // Events that name the account, and events that only name its Dodo customer, its orders,
    // its subscriptions or its payments (stored before the account was known to them).
    await client.query(
      `UPDATE billing_webhook_inbox i SET body='{}' WHERE i.body<>'{}' AND (i.user_id=$1 OR EXISTS (
         SELECT 1 FROM (
           SELECT dodo_customer_id AS ref FROM billing_customer WHERE user_id=$1
           UNION ALL SELECT id::text FROM billing_order WHERE user_id=$1
           UNION ALL SELECT dodo_subscription_id FROM billing_subscription WHERE user_id=$1
           UNION ALL SELECT dodo_payment_id FROM billing_payment WHERE user_id=$1
           -- Orders of Ahi credits (migration 0084); the orders and the ledger themselves stay.
           UNION ALL SELECT id::text FROM credit_order WHERE user_id=$1
           UNION ALL SELECT dodo_payment_id FROM credit_order
                      WHERE user_id=$1 AND dodo_payment_id IS NOT NULL
         ) known WHERE position(known.ref in i.body) > 0))`,
      [target.id],
    );
    await client.query(
      "UPDATE billing_subscription SET card_network=NULL, card_last4=NULL WHERE user_id=$1",
      [target.id],
    );
    await client.query("DELETE FROM billing_customer WHERE user_id=$1", [target.id]);
  }
  await client.query("DELETE FROM account_free_period WHERE user_id=$1", [target.id]);
  await client.query(
    "INSERT INTO account_erasure_receipt(request_id,account_id,processed_by) VALUES($1,$2,$3)",
    [requestId, target.id, operatorId],
  );
}

export function createAccountErasure(auth: AuthService, pool: Pool) {
  const access = createAccountAccess(auth);
  return async function erase(headers: Headers, requestId: unknown, confirmedEmail: unknown) {
    if (
      typeof requestId !== "string" ||
      !requestIdPattern.test(requestId) ||
      typeof confirmedEmail !== "string" ||
      !confirmedEmail.trim() ||
      confirmedEmail.trim().length > 254
    )
      throw new AccountAccessError(400, "INVALID_ERASURE_CONFIRMATION");

    const current = await access.session(headers);
    return accountTransaction(pool, async (client) => {
      const operator = await access.authority(client, current, true);
      const target = (
        await client.query<{ id: string; email: string; role: string; verified: boolean }>(
          `SELECT u.id,u.email,u.role,u."emailVerified" AS verified FROM support_request r JOIN auth_user u ON u.id=r.actor_id
           WHERE r.id=$1 AND r.subject='deletion' AND r.resolved_at IS NULL
              AND u.erased_at IS NULL
           FOR UPDATE OF u,r`,
          [requestId],
        )
      ).rows[0];
      if (!target) {
        const receipt = await client.query(
          "SELECT 1 FROM account_erasure_receipt WHERE request_id=$1",
          [requestId],
        );
        if (receipt.rowCount) return;
        throw new AccountAccessError(409, "ERASURE_REQUEST_CHANGED");
      }
      if (target.role !== "member" || target.id === operator.id)
        throw new AccountAccessError(403, "ERASURE_PROTECTED_ACCOUNT");
      if (confirmedEmail.trim().toLowerCase() !== target.email.toLowerCase())
        throw new AccountAccessError(400, "INVALID_ERASURE_CONFIRMATION");

      const pending = (
        await client.query<{ listing: boolean; booking: boolean }>(
          `SELECT
            EXISTS (
              SELECT 1 FROM directory_business WHERE owner_user_id=$1 AND deleted_at IS NULL
            ) AS listing,
            (EXISTS (
              SELECT 1 FROM booking_entry e JOIN directory_business b ON b.id=e.business_id
              WHERE e.status IN ('requested','confirmed') AND e.kind<>'block'
                AND e.ends_at>now() AND (e.customer_user_id=$1 OR b.owner_user_id=$1)
            ) OR EXISTS (
              SELECT 1 FROM rental_booking r JOIN directory_business b ON b.id=r.business_id
              WHERE r.status IN ('requested','confirmed') AND r.kind='customer'
                AND r.ends_at>now() AND (r.customer_id=$1 OR b.owner_user_id=$1)
            ) OR EXISTS (
              SELECT 1 FROM stay_booking s JOIN directory_business b ON b.id=s.business_id
              WHERE s.status IN ('requested','confirmed') AND s.kind='customer'
                AND s.check_out>=(now() AT TIME ZONE s.timezone)::date
                AND (s.customer_id=$1 OR b.owner_user_id=$1)
            )) AS booking`,
          [target.id],
        )
      ).rows[0];
      if (pending?.booking) throw new AccountAccessError(409, "ERASURE_BOOKING_PENDING");
      if (pending?.listing) throw new AccountAccessError(409, "ERASURE_BUSINESS_PENDING");

      await eraseAccountRows(client, target, requestId, operator.id);
      // "Profil je obrisan" to the address the person had, the one notice without an account
      // behind it (migration 0077); the address is forgotten once the mail is closed.
      if (target.verified)
        await queueNotice(
          client,
          "profile-deleted",
          { email: target.email },
          {
            erasureRequestId: requestId,
          },
        );
    });
  };
}

export function getAccountErasure() {
  const auth = getAuthService(),
    pool = getAuthDatabasePool();
  return auth && pool ? createAccountErasure(auth, pool) : null;
}
